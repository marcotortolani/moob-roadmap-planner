-- ============================================================================
-- Fase 0 — Seguridad crítica: cerrar los tres caminos a ADMIN
-- ============================================================================
--
-- Cubre:
--   SEC-01  El trigger handle_new_user NO debe leer el rol del metadata del
--           signup; siempre fuerza 'USER'. El rol real se asigna server-side al
--           aceptar la invitación (endpoint /api/invitations/accept).
--   SEC-02  Revocar el privilegio de columna `role` para el rol `authenticated`
--           (RLS en Postgres no es a nivel de columna). El cambio de rol queda
--           solo para el service role (endpoint admin /api/users/update-role).
--   SEC-03  La policy SELECT de `invitations` se restringe a `TO authenticated`
--           + rama ADMIN (elimina la lectura anónima de tokens/emails/roles), y
--           los tokens pasan a almacenarse como hash SHA-256 en vez de en claro.
--
-- Idempotente y transaccional (BEGIN/COMMIT, DROP POLICY IF EXISTS antes de
-- CREATE). Ejecutar en Supabase SQL Editor como un único script.
--
-- Requiere que RLS esté habilitada en `invitations`/`users`
-- (ver sql/schema/enable-rls.sql).
-- ============================================================================

BEGIN;

-- pgcrypto provee digest() para hashear los tokens existentes (SEC-03).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- SEC-01: Trigger handle_new_user fuerza rol 'USER'
-- ============================================================
-- El rol NUNCA se toma de raw_user_meta_data. Aunque un cliente llame a
-- auth.signUp con { data: { role: 'ADMIN' } }, el usuario se crea como USER.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (
    id,
    auth_user_id,
    email,
    role,
    first_name,
    last_name,
    avatar_url,
    created_at,
    updated_at
  )
  VALUES (
    gen_random_uuid()::text,
    new.id::text,
    new.email,
    -- SEC-01: rol forzado a USER; el rol real se asigna al aceptar la invitación.
    'USER'::public."Role",
    new.raw_user_meta_data->>'first_name',
    new.raw_user_meta_data->>'last_name',
    new.raw_user_meta_data->>'avatar_url',
    now(),
    now()
  );

  RETURN new;

EXCEPTION
  WHEN others THEN
    RAISE WARNING 'Failed to create user record for %: %', new.email, SQLERRM;
    RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- SEC-02: Revocar UPDATE de la columna `role` a `authenticated`
-- ============================================================
-- Se quita el UPDATE a nivel de tabla (que abarcaría todas las columnas) y se
-- conceden solo las columnas de perfil. Así un USER no puede auto-promoverse con
-- un UPDATE directo desde el navegador con la anon key.

REVOKE UPDATE ON public.users FROM authenticated;
REVOKE UPDATE ON public.users FROM anon;

GRANT UPDATE (first_name, last_name, avatar_url, updated_at)
  ON public.users TO authenticated;

-- ============================================================
-- SEC-03a: Migrar tokens de invitación existentes a hash SHA-256
-- ============================================================
-- Los enlaces ya enviados llevan el token en claro; al hashear la columna, el
-- backend hashea el token del enlace y compara. Idempotente: solo hashea filas
-- cuyo token todavía NO es un hash hex de 64 caracteres.

UPDATE public.invitations
SET token = encode(digest(token, 'sha256'), 'hex')
WHERE token !~ '^[0-9a-f]{64}$';

-- ============================================================
-- SEC-03b: SELECT de invitations solo para authenticated + ADMIN
-- ============================================================
-- Se elimina la rama pública (status = 'PENDING') que permitía a un anónimo
-- leer token/email/role de todas las invitaciones pendientes. La validación y
-- aceptación se hacen con service role (bypassa RLS), así que no se necesita
-- lectura pública.

DROP POLICY IF EXISTS "Read invitations" ON public.invitations;
DROP POLICY IF EXISTS "Admins can read invitations" ON public.invitations;
DROP POLICY IF EXISTS "Public can read invitation by token" ON public.invitations;

CREATE POLICY "Read invitations"
  ON public.invitations FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

COMMIT;

-- ============================================================
-- Verificación (solo lectura)
-- ============================================================

-- 1. Trigger fuerza USER: crear un signup con role:'ADMIN' debe quedar USER.
SELECT 'handle_new_user redefinida' AS check, prosrc LIKE '%''USER''::public."Role"%' AS forces_user
FROM pg_proc WHERE proname = 'handle_new_user';

-- 2. authenticated ya NO puede actualizar la columna role.
SELECT 'grants role column' AS check, grantee, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'role';

-- 3. Policy SELECT de invitations restringida a authenticated.
SELECT 'invitations SELECT policy' AS check, policyname, roles, qual
FROM pg_policies
WHERE tablename = 'invitations' AND cmd = 'SELECT';

-- 4. Tokens ya hasheados (todos deben cumplir el patrón hex de 64).
SELECT 'tokens hashed' AS check, count(*) FILTER (WHERE token ~ '^[0-9a-f]{64}$') AS hashed,
       count(*) AS total
FROM public.invitations;
