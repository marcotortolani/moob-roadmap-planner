-- ============================================================================
-- Fase 2b — Alineación de RLS con el RBAC de la app (DB-01, DB-02)
-- ============================================================================
--
-- ⚠️ NO APLICAR TODAVÍA. Este script se preparó mientras OTRA sesión está
--    modificando el esquema (prisma/schema.prisma, database.types.ts, tablas de
--    "etapas"/"tipos" de producto). Aplicar cambios de RLS mientras el esquema
--    está en movimiento puede romper el testing de esa feature. Coordinar antes
--    de ejecutar: correrlo recién cuando la feature v0.10.x esté estable y
--    mergeada, y revalidar que el path de borrado de hijos siga usando la RPC
--    SECURITY DEFINER `replace_product_children` (que bypassa RLS).
--
-- Qué corrige:
--   DB-01  Las policies DELETE de milestones/custom_urls/holidays hoy conceden
--          el borrado a ADMIN **y** USER (roles {public}), pero el RBAC de la app
--          (src/lib/rbac/permissions.ts) niega a USER `milestones:delete` y
--          `holidays:delete`. Un USER puede hoy borrar hijos/festivos de otros
--          llamando la anon key directamente, aunque la UI lo esconda.
--          → Se restringen esos DELETE a ADMIN. El borrado legítimo de
--            milestones/custom_urls durante la edición de un producto NO usa
--            estas policies: pasa por la RPC `replace_product_children`
--            (SECURITY DEFINER), que bypassa RLS. Por eso restringir el DELETE
--            directo a ADMIN es seguro para el flujo normal.
--   DB-02  `operators` y `product_names` no tienen policy DELETE, así que el
--          `.delete()` del cliente devuelve 0 filas en silencio. Se agrega una
--          policy DELETE para ADMIN (o eliminar la operación del repo; acá se
--          opta por permitirla a ADMIN).
--
-- Fuera de alcance (lo maneja la otra sesión / futura fase): RLS de las tablas
-- nuevas de la feature (product_types, product_stages) — todavía no existen en
-- la base al momento de escribir esto.
--
-- Idempotente y transaccional. Nombres de policy actuales verificados en la DB:
--   "Admin and User can delete custom_urls" / "...holidays" / "...milestones".
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Helper conceptual: "el usuario actual es ADMIN". Se inlinea en cada policy
-- para no depender de una función; (SELECT auth.uid()) evita revalidar por fila.
-- ---------------------------------------------------------------------------

-- ===== DB-01: milestones DELETE → solo ADMIN =====
DROP POLICY IF EXISTS "Admin and User can delete milestones" ON public.milestones;
DROP POLICY IF EXISTS "Admins can delete milestones" ON public.milestones;

CREATE POLICY "Admins can delete milestones"
  ON public.milestones FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ===== DB-01: custom_urls DELETE → solo ADMIN =====
DROP POLICY IF EXISTS "Admin and User can delete custom_urls" ON public.custom_urls;
DROP POLICY IF EXISTS "Admins can delete custom_urls" ON public.custom_urls;

CREATE POLICY "Admins can delete custom_urls"
  ON public.custom_urls FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ===== DB-01: holidays DELETE → solo ADMIN =====
-- Nota: la UI de borrado de festivos debe quedar oculta/deshabilitada para USER
-- (ya lo contempla el RBAC). Con esta policy, un USER que intente borrar por API
-- recibe 0 filas afectadas.
DROP POLICY IF EXISTS "Admin and User can delete holidays" ON public.holidays;
DROP POLICY IF EXISTS "Admins can delete holidays" ON public.holidays;

CREATE POLICY "Admins can delete holidays"
  ON public.holidays FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ===== DB-02: operators DELETE → ADMIN (no existía policy) =====
DROP POLICY IF EXISTS "Admins can delete operators" ON public.operators;

CREATE POLICY "Admins can delete operators"
  ON public.operators FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ===== DB-02: product_names DELETE → ADMIN (no existía policy) =====
DROP POLICY IF EXISTS "Admins can delete product_names" ON public.product_names;

CREATE POLICY "Admins can delete product_names"
  ON public.product_names FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ===== DB-01 (extensión v1.0): product_stages DELETE → solo ADMIN =====
-- La migración 001 de features creó el DELETE para ADMIN+USER (patrón milestones).
-- Se restringe SOLO el DELETE directo a ADMIN, por consistencia con el RBAC y
-- porque el borrado legítimo de etapas pasa por la RPC replace_product_children
-- (SECURITY DEFINER, bypassa RLS). ⚠️ NO se toca INSERT/UPDATE: el toggle de
-- "completada" del checklist usa UPDATE directo (no la RPC), así que restringir
-- UPDATE rompería el checklist para el rol USER.
DROP POLICY IF EXISTS "Admin and User can delete product_stages" ON public.product_stages;
DROP POLICY IF EXISTS "Admins can delete product_stages" ON public.product_stages;

CREATE POLICY "Admins can delete product_stages"
  ON public.product_stages FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

COMMIT;

-- ============================================================================
-- Verificación (solo lectura)
-- ============================================================================
SELECT tablename, policyname, roles::text, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('milestones','custom_urls','holidays','operators','product_names','product_stages')
  AND cmd = 'DELETE'
ORDER BY tablename;
