-- ============================================================================
-- Mejoras v1.0 — Fase 3: mailing por grupos y eventos
-- ============================================================================
--
-- Cubre los entregables de la Fase 3 del plan (PLAN-MEJORAS-2026.md):
--
--   1. Tabla `mail_groups`        — grupos de destinatarios ("Producto",
--                                   "Comercial", "IT", ...).
--   2. Tabla `mail_group_members` — miembros de cada grupo: usuarios de la app
--                                   (user_id) o mails externos (email).
--   3. Tabla `mail_rules`         — evento → grupo, activable/desactivable y
--                                   opcionalmente acotada a un tipo de producto.
--   4. Tabla `mail_log`           — auditoría de envíos (quién, qué, a quiénes,
--                                   resultado).
--   5. Seed de los tres grupos de sistema y sus reglas por defecto.
--   6. RLS: lectura para `authenticated`, escritura solo ADMIN. `mail_log` solo
--      lo lee un ADMIN y solo lo escribe el service role (bypassa RLS).
--   7. Índices de FKs, del log y de la unicidad de reglas/miembros.
--
-- NOTA sobre el proveedor de mail: el envío real lo hace **SendGrid**
-- (`src/lib/sendgrid/`), no Resend. Esta migración es agnóstica del proveedor.
--
-- Idempotente y transaccional (BEGIN/COMMIT, `IF NOT EXISTS`,
-- `DROP POLICY IF EXISTS` antes de `CREATE`). Se puede correr más de una vez
-- sin duplicar grupos, miembros ni reglas.
--
-- Requiere que estén aplicadas las migraciones 001 y 002 (necesita
-- `public.product_types`).
--
-- Ejecutar en Supabase SQL Editor (o vía psql) como un único script.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. mail_groups
-- ============================================================
-- `is_system` marca los grupos seedeados (Producto / Comercial / IT): se pueden
-- editar y se les pueden agregar/quitar miembros, pero no se borran.

CREATE TABLE IF NOT EXISTS public.mail_groups (
  id          text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name        text NOT NULL UNIQUE,
  description text,
  is_system   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mail_groups IS
  'Grupo de destinatarios de mailing (Producto, Comercial, IT, ...).';
COMMENT ON COLUMN public.mail_groups.is_system IS
  'Grupos seedeados por la app: editables, pero no borrables.';

-- ============================================================
-- 2. mail_group_members
-- ============================================================
-- Un miembro es o bien un usuario de la app (`user_id`) o bien un mail externo
-- (`email` + `name` opcional). El CHECK obliga a que haya al menos uno de los
-- dos; los índices únicos parciales evitan duplicar la misma persona dentro de
-- un grupo (el mail se compara en minúsculas).

CREATE TABLE IF NOT EXISTS public.mail_group_members (
  id         text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  group_id   text NOT NULL REFERENCES public.mail_groups(id) ON DELETE CASCADE,
  user_id    text REFERENCES public.users(id) ON DELETE CASCADE,
  email      text,
  name       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mail_group_members_user_or_email_check
    CHECK (user_id IS NOT NULL OR email IS NOT NULL)
);

COMMENT ON TABLE public.mail_group_members IS
  'Miembro de un grupo: usuario de la app (user_id) o mail externo (email).';
COMMENT ON COLUMN public.mail_group_members.name IS
  'Nombre para mostrar; solo se usa en los miembros externos.';

CREATE UNIQUE INDEX IF NOT EXISTS mail_group_members_group_user_uidx
  ON public.mail_group_members (group_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS mail_group_members_group_email_uidx
  ON public.mail_group_members (group_id, lower(email))
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS mail_group_members_group_id_idx
  ON public.mail_group_members (group_id);

-- ============================================================
-- 3. mail_rules
-- ============================================================
-- Regla = "cuando pasa EVENTO, avisar al GRUPO". `product_type_id` NULL
-- significa "para productos de cualquier tipo".
--
-- El UNIQUE trata el NULL como un valor concreto (COALESCE a la cadena vacía):
-- sin eso, Postgres permitiría insertar N veces la misma regla "para todos los
-- tipos", porque NULL nunca es igual a NULL.

CREATE TABLE IF NOT EXISTS public.mail_rules (
  id              text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event           text NOT NULL,
  group_id        text NOT NULL REFERENCES public.mail_groups(id) ON DELETE CASCADE,
  enabled         boolean NOT NULL DEFAULT true,
  product_type_id text REFERENCES public.product_types(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mail_rules_event_check CHECK (
    event IN (
      'STAGE_COMPLETED',
      'ALL_STAGES_COMPLETED',
      'READY_FOR_PRODUCTION',
      'PRODUCT_LIVE'
    )
  )
);

COMMENT ON TABLE public.mail_rules IS
  'Regla de mailing: evento + grupo destinatario, opcionalmente por tipo.';
COMMENT ON COLUMN public.mail_rules.product_type_id IS
  'NULL = la regla aplica a productos de cualquier tipo.';

CREATE UNIQUE INDEX IF NOT EXISTS mail_rules_event_group_type_uidx
  ON public.mail_rules (event, group_id, COALESCE(product_type_id, ''));

CREATE INDEX IF NOT EXISTS mail_rules_event_enabled_idx
  ON public.mail_rules (event, enabled);

CREATE INDEX IF NOT EXISTS mail_rules_group_id_idx
  ON public.mail_rules (group_id);

-- ============================================================
-- 4. mail_log
-- ============================================================
-- Auditoría de envíos: sirve para responder "¿le llegó el mail a IT?".
-- `recipients` guarda el array JSON de destinatarios resueltos.
-- El producto se referencia con ON DELETE SET NULL para no perder el historial
-- si después se borra el producto.

CREATE TABLE IF NOT EXISTS public.mail_log (
  id              text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event           text NOT NULL,
  product_id      text REFERENCES public.products(id) ON DELETE SET NULL,
  product_name    text,
  stage_name      text,
  recipients      jsonb NOT NULL DEFAULT '[]'::jsonb,
  status          text NOT NULL,
  error           text,
  triggered_by_id text REFERENCES public.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mail_log_status_check CHECK (status IN ('SENT', 'ERROR'))
);

COMMENT ON TABLE public.mail_log IS
  'Log de envíos de mailing por evento (auditoría, solo lectura para ADMIN).';
COMMENT ON COLUMN public.mail_log.product_name IS
  'Nombre del producto al momento del envío: sobrevive al borrado del producto.';

CREATE INDEX IF NOT EXISTS mail_log_created_at_idx
  ON public.mail_log (created_at DESC);

CREATE INDEX IF NOT EXISTS mail_log_product_id_idx
  ON public.mail_log (product_id);

-- ============================================================
-- 5. Seed de grupos y reglas por defecto
-- ============================================================
-- Los grupos arrancan SIN miembros: los carga un ADMIN desde la pantalla de
-- administración de mailing. Sin miembros, los eventos son un no-op silencioso.

INSERT INTO public.mail_groups (name, description, is_system)
VALUES
  ('Producto',
   'Equipo de producto: avisos de avance del checklist de etapas.',
   true),
  ('Comercial',
   'Equipo comercial: avisos de producto terminado y listo para producción.',
   true),
  ('IT',
   'Equipo de IT / infraestructura: pedidos formales de pase a producción.',
   true)
ON CONFLICT (name) DO NOTHING;

-- Reglas por defecto (todas activas y para cualquier tipo de producto):
--   Producto  ← STAGE_COMPLETED
--   Comercial ← ALL_STAGES_COMPLETED
--   IT        ← READY_FOR_PRODUCTION
-- No se usa ON CONFLICT porque el UNIQUE es un índice con expresión: se filtra
-- con NOT EXISTS, que es igual de idempotente.

INSERT INTO public.mail_rules (event, group_id, enabled, product_type_id)
SELECT r.event, g.id, true, NULL
FROM (
  VALUES
    ('STAGE_COMPLETED',      'Producto'),
    ('ALL_STAGES_COMPLETED', 'Comercial'),
    ('READY_FOR_PRODUCTION', 'IT')
) AS r(event, group_name)
JOIN public.mail_groups g ON g.name = r.group_name
WHERE NOT EXISTS (
  SELECT 1 FROM public.mail_rules mr
  WHERE mr.event = r.event
    AND mr.group_id = g.id
    AND mr.product_type_id IS NULL
);

-- ============================================================
-- 6. RLS
-- ============================================================
-- Criterio:
--   mail_groups / mail_group_members / mail_rules
--     SELECT → solo `authenticated` (la config de mailing no es pública).
--     INSERT/UPDATE/DELETE → solo ADMIN (mismo patrón que product_types).
--   mail_log
--     SELECT → solo ADMIN. Sin policies de escritura: escribe únicamente el
--     service role desde el server, que bypassa RLS.
-- Se usa (SELECT auth.uid()) para que Postgres evalúe la función una sola vez.

ALTER TABLE public.mail_groups        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_rules         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_log           ENABLE ROW LEVEL SECURITY;

-- ── mail_groups ─────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated can read mail_groups" ON public.mail_groups;
DROP POLICY IF EXISTS "Only Admin can insert mail_groups" ON public.mail_groups;
DROP POLICY IF EXISTS "Only Admin can update mail_groups" ON public.mail_groups;
DROP POLICY IF EXISTS "Only Admin can delete mail_groups" ON public.mail_groups;

CREATE POLICY "Authenticated can read mail_groups"
  ON public.mail_groups FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Only Admin can insert mail_groups"
  ON public.mail_groups FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can update mail_groups"
  ON public.mail_groups FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- Los grupos de sistema no se borran ni siendo ADMIN.
CREATE POLICY "Only Admin can delete mail_groups"
  ON public.mail_groups FOR DELETE
  TO authenticated
  USING (
    is_system = false
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ── mail_group_members ──────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated can read mail_group_members" ON public.mail_group_members;
DROP POLICY IF EXISTS "Only Admin can insert mail_group_members" ON public.mail_group_members;
DROP POLICY IF EXISTS "Only Admin can update mail_group_members" ON public.mail_group_members;
DROP POLICY IF EXISTS "Only Admin can delete mail_group_members" ON public.mail_group_members;

CREATE POLICY "Authenticated can read mail_group_members"
  ON public.mail_group_members FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Only Admin can insert mail_group_members"
  ON public.mail_group_members FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can update mail_group_members"
  ON public.mail_group_members FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can delete mail_group_members"
  ON public.mail_group_members FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ── mail_rules ──────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated can read mail_rules" ON public.mail_rules;
DROP POLICY IF EXISTS "Only Admin can insert mail_rules" ON public.mail_rules;
DROP POLICY IF EXISTS "Only Admin can update mail_rules" ON public.mail_rules;
DROP POLICY IF EXISTS "Only Admin can delete mail_rules" ON public.mail_rules;

CREATE POLICY "Authenticated can read mail_rules"
  ON public.mail_rules FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Only Admin can insert mail_rules"
  ON public.mail_rules FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can update mail_rules"
  ON public.mail_rules FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can delete mail_rules"
  ON public.mail_rules FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ── mail_log: solo lectura, solo ADMIN ──────────────────────
-- Sin policies de INSERT/UPDATE/DELETE a propósito: con RLS activa y sin
-- policy, ningún cliente `authenticated` puede escribir. El endpoint del server
-- escribe con el service role, que bypassa RLS.
DROP POLICY IF EXISTS "Only Admin can read mail_log" ON public.mail_log;

CREATE POLICY "Only Admin can read mail_log"
  ON public.mail_log FOR SELECT
  TO authenticated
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

-- Grupos seedeados y cuántos miembros tiene cada uno
SELECT g.name, g.is_system, COUNT(m.id) AS miembros
FROM public.mail_groups g
LEFT JOIN public.mail_group_members m ON m.group_id = g.id
GROUP BY g.id, g.name, g.is_system
ORDER BY g.name;

-- Reglas por defecto (deben ser 3, todas enabled y sin tipo)
SELECT r.event, g.name AS grupo, r.enabled, r.product_type_id
FROM public.mail_rules r
JOIN public.mail_groups g ON g.id = r.group_id
ORDER BY r.event, g.name;

-- RLS activa en las tablas nuevas
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'mail_groups', 'mail_group_members', 'mail_rules', 'mail_log'
  )
ORDER BY tablename;

-- Policies de mail_log (debe haber solo la de SELECT para ADMIN)
SELECT policyname, cmd
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'mail_log'
ORDER BY policyname;
