-- ============================================================================
-- Mejoras v1.0 — Fase 1: tipos de producto y checklist de etapas
-- ============================================================================
--
-- Cubre los entregables de la Fase 1 del plan (PLAN-MEJORAS-2026.md):
--
--   1. Tabla `product_types`     — tipo de producto = plantilla de etapas +
--                                  qué campos de URL muestra el formulario.
--   2. Tabla `stage_templates`   — etapas por defecto de cada tipo.
--   3. Tabla `product_stages`    — checklist real de cada producto.
--   4. Columna `products.product_type_id` (nullable) + FK.
--   5. Seed de los dos tipos de sistema: "Portal de contenido" (9 etapas) y
--      "Genérico / a medida" (sin etapas).
--   6. Backfill: los productos existentes quedan como "Portal de contenido" y
--      reciben las 9 etapas de la plantilla.
--   7. RLS en las tres tablas nuevas, con el mismo criterio que
--      `products`/`milestones` (lectura para todos, escritura ADMIN/USER;
--      BLOCKED y GUEST quedan sin escritura).
--   8. Índices de las FKs y del filtro por etapa completada.
--
-- NO toca `products.wp_content_test_url`: el campo se retira de la UI en esta
-- fase, pero la columna queda en la base por si hay que recuperar datos. El
-- drop físico va en una migración posterior.
--
-- Idempotente y transaccional (BEGIN/COMMIT, `IF NOT EXISTS`,
-- `DROP POLICY IF EXISTS` antes de `CREATE`). Se puede correr más de una vez
-- sin duplicar tipos, plantillas ni etapas.
--
-- Ejecutar en Supabase SQL Editor (o vía psql) como un único script.
-- ============================================================================

BEGIN;

-- pgcrypto/pgcrypto-compatible: gen_random_uuid() ya viene en Postgres 13+,
-- pero la extensión se asegura por si la instancia es más vieja.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. product_types
-- ============================================================
-- `url_fields` es un array JSON con los nombres (camelCase, como en el form)
-- de los campos de URL que aplican al tipo. Ej.:
--   ["productiveUrl", "wpContentProdUrl", "chatbotUrl"]
-- `is_system` marca los tipos que la app no permite borrar.

CREATE TABLE IF NOT EXISTS public.product_types (
  id          text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name        text NOT NULL UNIQUE,
  description text,
  is_system   boolean NOT NULL DEFAULT false,
  url_fields  jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.product_types IS
  'Tipo de producto: define qué campos de URL aplican y la plantilla de etapas.';
COMMENT ON COLUMN public.product_types.url_fields IS
  'Array JSON de nombres de campos de URL del formulario (camelCase).';

-- ============================================================
-- 2. stage_templates
-- ============================================================
-- Etapas por defecto de un tipo. Se copian a `product_stages` al crear un
-- producto de ese tipo. La columna de orden se llama `sort_order` para no usar
-- la palabra reservada `order`.

CREATE TABLE IF NOT EXISTS public.stage_templates (
  id              text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name            text NOT NULL,
  sort_order      integer NOT NULL DEFAULT 0,
  product_type_id text NOT NULL
                  REFERENCES public.product_types(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.stage_templates IS
  'Plantilla de etapas por tipo de producto (se copia al crear el producto).';

-- ============================================================
-- 3. product_stages
-- ============================================================
-- Checklist operativo de un producto concreto. No tiene fechas: convive con
-- `milestones` (que sí planifica en el calendario) sin reemplazarlo.

CREATE TABLE IF NOT EXISTS public.product_stages (
  id               text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name             text NOT NULL,
  sort_order       integer NOT NULL DEFAULT 0,
  completed        boolean NOT NULL DEFAULT false,
  completed_at     timestamptz,
  completed_by_id  text REFERENCES public.users(id) ON DELETE SET NULL,
  responsible_id   text REFERENCES public.users(id) ON DELETE SET NULL,
  responsible_name text,
  product_id       text NOT NULL
                   REFERENCES public.products(id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.product_stages IS
  'Checklist de etapas de un producto: avance operativo, sin fechas.';
COMMENT ON COLUMN public.product_stages.responsible_name IS
  'Responsable como texto libre, para externos que no son usuarios de la app.';

-- ============================================================
-- 4. products.product_type_id
-- ============================================================
-- Nullable a propósito: primero se agrega la columna, después se backfillea.
-- Se deja nullable de forma permanente para no romper inserts legacy.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_type_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_product_type_id_fkey'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_product_type_id_fkey
      FOREIGN KEY (product_type_id)
      REFERENCES public.product_types(id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- ============================================================
-- 5. Seed de los tipos de sistema
-- ============================================================
-- "Portal de contenido" reproduce el comportamiento actual de la app.
-- "Genérico / a medida" no precarga etapas: el creador arma el checklist.

INSERT INTO public.product_types (name, description, is_system, url_fields)
VALUES (
  'Portal de contenido',
  'Portal de contenido con WordPress y chatbot (comportamiento histórico de la app).',
  true,
  '["productiveUrl", "wpContentProdUrl", "chatbotUrl"]'::jsonb
)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.product_types (name, description, is_system, url_fields)
VALUES (
  'Genérico / a medida',
  'Producto sin plantilla: el checklist de etapas se arma desde cero.',
  true,
  '["productiveUrl"]'::jsonb
)
ON CONFLICT (name) DO NOTHING;

-- Plantilla de 9 etapas del portal de contenido, en el orden pedido.
-- Idempotente: solo inserta las que falten (por nombre dentro del tipo).
INSERT INTO public.stage_templates (name, sort_order, product_type_id)
SELECT plantilla.name, plantilla.sort_order, pt.id
FROM public.product_types pt
CROSS JOIN (
  VALUES
    ('Diseñar el portal',                1),
    ('Desarrollar el portal',            2),
    ('URL de prod',                      3),
    ('URL de content',                   4),
    ('URL de chatbot',                   5),
    ('Pedido de términos y condiciones', 6),
    ('Generar contenido',                7),
    ('Calendarizar contenido',           8),
    ('Subir contenido',                  9)
) AS plantilla(name, sort_order)
WHERE pt.name = 'Portal de contenido'
  AND NOT EXISTS (
    SELECT 1 FROM public.stage_templates st
    WHERE st.product_type_id = pt.id
      AND st.name = plantilla.name
  );

-- ============================================================
-- 6. Backfill de productos existentes
-- ============================================================
-- 6.a Todo producto sin tipo pasa a ser "Portal de contenido".

UPDATE public.products p
SET product_type_id = pt.id
FROM public.product_types pt
WHERE pt.name = 'Portal de contenido'
  AND p.product_type_id IS NULL;

-- 6.b Cada producto existente recibe las 9 etapas de la plantilla del portal.
-- Solo se aplica a los productos que todavía no tienen ninguna etapa, así el
-- script se puede correr de nuevo sin duplicar checklists ni pisar avances.

INSERT INTO public.product_stages (name, sort_order, product_id)
SELECT st.name, st.sort_order, p.id
FROM public.products p
JOIN public.product_types pt ON pt.id = p.product_type_id
JOIN public.stage_templates st ON st.product_type_id = pt.id
WHERE pt.name = 'Portal de contenido'
  AND NOT EXISTS (
    SELECT 1 FROM public.product_stages ps
    WHERE ps.product_id = p.id
  );

-- ============================================================
-- 7. RLS
-- ============================================================
-- Mismo criterio que products/milestones:
--   SELECT  → abierto (la app ya filtra por sesión en el cliente).
--   INSERT/UPDATE/DELETE → solo usuarios con rol ADMIN o USER.
-- GUEST y BLOCKED no matchean el EXISTS, así que no pueden escribir.
-- Se usa (SELECT auth.uid()) para que Postgres evalúe la función una sola vez.

ALTER TABLE public.product_types   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_stages  ENABLE ROW LEVEL SECURITY;

-- ── product_types: solo ADMIN administra los tipos ──────────
DROP POLICY IF EXISTS "Everyone can read product_types" ON public.product_types;
DROP POLICY IF EXISTS "Only Admin can insert product_types" ON public.product_types;
DROP POLICY IF EXISTS "Only Admin can update product_types" ON public.product_types;
DROP POLICY IF EXISTS "Only Admin can delete product_types" ON public.product_types;

CREATE POLICY "Everyone can read product_types"
  ON public.product_types FOR SELECT
  USING (true);

CREATE POLICY "Only Admin can insert product_types"
  ON public.product_types FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can update product_types"
  ON public.product_types FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- Los tipos de sistema (is_system) no se borran ni siendo ADMIN.
CREATE POLICY "Only Admin can delete product_types"
  ON public.product_types FOR DELETE
  USING (
    is_system = false
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ── stage_templates: solo ADMIN edita plantillas ────────────
DROP POLICY IF EXISTS "Everyone can read stage_templates" ON public.stage_templates;
DROP POLICY IF EXISTS "Only Admin can insert stage_templates" ON public.stage_templates;
DROP POLICY IF EXISTS "Only Admin can update stage_templates" ON public.stage_templates;
DROP POLICY IF EXISTS "Only Admin can delete stage_templates" ON public.stage_templates;

CREATE POLICY "Everyone can read stage_templates"
  ON public.stage_templates FOR SELECT
  USING (true);

CREATE POLICY "Only Admin can insert stage_templates"
  ON public.stage_templates FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can update stage_templates"
  ON public.stage_templates FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

CREATE POLICY "Only Admin can delete stage_templates"
  ON public.stage_templates FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text = 'ADMIN'
    )
  );

-- ── product_stages: mismo criterio que milestones ───────────
DROP POLICY IF EXISTS "Everyone can read product_stages" ON public.product_stages;
DROP POLICY IF EXISTS "Admin and User can insert product_stages" ON public.product_stages;
DROP POLICY IF EXISTS "Admin and User can update product_stages" ON public.product_stages;
DROP POLICY IF EXISTS "Admin and User can delete product_stages" ON public.product_stages;

CREATE POLICY "Everyone can read product_stages"
  ON public.product_stages FOR SELECT
  USING (true);

CREATE POLICY "Admin and User can insert product_stages"
  ON public.product_stages FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text IN ('ADMIN', 'USER')
    )
  );

CREATE POLICY "Admin and User can update product_stages"
  ON public.product_stages FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text IN ('ADMIN', 'USER')
    )
  );

CREATE POLICY "Admin and User can delete product_stages"
  ON public.product_stages FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = (SELECT auth.uid())::text
        AND u.role::text IN ('ADMIN', 'USER')
    )
  );

-- ============================================================
-- 8. Índices
-- ============================================================

CREATE INDEX IF NOT EXISTS product_stages_product_id_idx
  ON public.product_stages (product_id);

CREATE INDEX IF NOT EXISTS product_stages_completed_idx
  ON public.product_stages (completed);

CREATE INDEX IF NOT EXISTS stage_templates_product_type_id_idx
  ON public.stage_templates (product_type_id);

CREATE INDEX IF NOT EXISTS products_product_type_id_idx
  ON public.products (product_type_id);

COMMIT;

-- ============================================================
-- Verificación (solo lectura)
-- ============================================================

-- Tipos y cuántas etapas tiene cada plantilla
SELECT pt.name, pt.is_system, pt.url_fields, COUNT(st.id) AS etapas_plantilla
FROM public.product_types pt
LEFT JOIN public.stage_templates st ON st.product_type_id = pt.id
GROUP BY pt.id, pt.name, pt.is_system, pt.url_fields
ORDER BY pt.name;

-- Productos sin tipo asignado (debe dar 0)
SELECT COUNT(*) AS productos_sin_tipo
FROM public.products
WHERE product_type_id IS NULL;

-- Productos sin etapas (debe dar 0 para los de tipo portal)
SELECT COUNT(*) AS productos_sin_etapas
FROM public.products p
WHERE NOT EXISTS (
  SELECT 1 FROM public.product_stages ps WHERE ps.product_id = p.id
);

-- RLS activa en las tablas nuevas
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('product_types', 'stage_templates', 'product_stages')
ORDER BY tablename;
