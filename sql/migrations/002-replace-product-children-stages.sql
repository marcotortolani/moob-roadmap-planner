-- ============================================================================
-- Mejoras v1.0 — Fase 2: el reemplazo atómico de hijos incluye `product_stages`
-- ----------------------------------------------------------------------------
--
-- Extiende `replace_product_children` (sql/fixes/replace-product-children.sql)
-- con un cuarto parámetro `p_stages`, para que el checklist de etapas se
-- reemplace en la MISMA transacción que milestones y custom_urls: o se aplica
-- todo, o nada.
--
-- Preservación del avance
-- -----------------------
-- El formulario edita nombres, orden y responsables, pero NUNCA el estado de
-- completado (eso vive en el detalle del producto, con su propia mutación).
-- Por eso el payload del form no manda las claves `completed`/`completed_at`/
-- `completed_by_id`, y esta función, al reinsertar, recupera esos valores del
-- snapshot previo matcheando por `id` de etapa. Una etapa que persiste conserva
-- su avance; una etapa nueva (sin id previo) nace sin completar.
-- Si el payload SÍ trae la clave, gana el payload (override explícito).
--
-- Idempotente: DROP de la firma vieja de 3 argumentos + CREATE OR REPLACE de la
-- nueva de 4. El DROP es necesario porque, al tener defaults, dejar ambas
-- versiones haría ambigua toda llamada con 3 argumentos.
--
-- NO ejecutar a mano contra la base: lo aplica el orquestador antes de deployar.
-- ============================================================================

-- Todo en una transacción: sin ventana entre el DROP y el CREATE en la que la
-- función no exista para el código deployado.
BEGIN;

-- Firma vieja (3 args): se elimina para no dejar overloads ambiguos.
DROP FUNCTION IF EXISTS public.replace_product_children(text, jsonb, jsonb);

-- Semántica de los parámetros de hijos (igual que antes, ahora también stages):
--   NULL            → no tocar ese conjunto (no borra ni inserta)
--   '[]'::jsonb     → reemplazar por vacío (borra todos los hijos)
--   [ {...}, ... ]  → reemplazar por esos hijos (borra + inserta)
CREATE OR REPLACE FUNCTION public.replace_product_children(
  p_product_id text,
  p_milestones jsonb DEFAULT NULL,
  p_custom_urls jsonb DEFAULT NULL,
  p_stages jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- Snapshot { stage_id: { completed, completed_at, completed_by_id } } tomado
  -- ANTES del DELETE, para poder preservar el avance de las etapas que siguen.
  v_prev_stages jsonb;
BEGIN
  -- Autorización explícita: sólo ADMIN/USER pueden modificar hijos, mismo
  -- criterio que la policy RLS de products (INSERT/UPDATE = ADMIN+USER). Al ser
  -- SECURITY DEFINER esta función bypassa RLS, así que sin este chequeo un
  -- GUEST/BLOCKED/anon con un JWT válido podría invocarla directo por rpc().
  IF NOT EXISTS (
    SELECT 1 FROM users u
    WHERE u.auth_user_id = (SELECT auth.uid())::text
      AND u.role::text IN ('ADMIN', 'USER')
  ) THEN
    RAISE EXCEPTION 'No autorizado para modificar los hijos del producto'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Verificar que el producto existe. Si no, abortamos toda la transacción
  -- para no dejar hijos huérfanos ni tragar el error silenciosamente.
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Producto % no encontrado', p_product_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- ----- Milestones (sólo si se pasó el conjunto) -----
  IF p_milestones IS NOT NULL THEN
    DELETE FROM milestones WHERE product_id = p_product_id;

    IF jsonb_array_length(p_milestones) > 0 THEN
      INSERT INTO milestones (id, name, start_date, end_date, status, product_id, created_at, updated_at)
      SELECT
        COALESCE(NULLIF(m->>'id', ''), gen_random_uuid()::text),
        m->>'name',
        (m->>'start_date')::timestamp,
        (m->>'end_date')::timestamp,
        (m->>'status')::"MilestoneStatus",
        p_product_id,
        COALESCE(NULLIF(m->>'created_at', '')::timestamp, now()),
        COALESCE(NULLIF(m->>'updated_at', '')::timestamp, now())
      FROM jsonb_array_elements(p_milestones) AS m;
    END IF;
  END IF;

  -- ----- Custom URLs (sólo si se pasó el conjunto) -----
  IF p_custom_urls IS NOT NULL THEN
    DELETE FROM custom_urls WHERE product_id = p_product_id;

    IF jsonb_array_length(p_custom_urls) > 0 THEN
      INSERT INTO custom_urls (id, label, url, product_id)
      SELECT
        COALESCE(NULLIF(u->>'id', ''), gen_random_uuid()::text),
        u->>'label',
        u->>'url',
        p_product_id
      FROM jsonb_array_elements(p_custom_urls) AS u;
    END IF;
  END IF;

  -- ----- Etapas del checklist (sólo si se pasó el conjunto) -----
  IF p_stages IS NOT NULL THEN
    -- 1. Snapshot del avance actual, indexado por id de etapa.
    SELECT COALESCE(
             jsonb_object_agg(
               ps.id,
               jsonb_build_object(
                 'completed', ps.completed,
                 'completed_at', ps.completed_at,
                 'completed_by_id', ps.completed_by_id
               )
             ),
             '{}'::jsonb
           )
      INTO v_prev_stages
      FROM product_stages ps
     WHERE ps.product_id = p_product_id;

    -- 2. Borrado + reinserción dentro de la misma transacción.
    DELETE FROM product_stages WHERE product_id = p_product_id;

    IF jsonb_array_length(p_stages) > 0 THEN
      INSERT INTO product_stages (
        id, name, sort_order, completed, completed_at, completed_by_id,
        responsible_id, responsible_name, product_id, created_at, updated_at
      )
      SELECT
        COALESCE(NULLIF(s->>'id', ''), gen_random_uuid()::text),
        s->>'name',
        COALESCE((s->>'sort_order')::integer, 0),
        -- El payload manda sólo si trae la clave; si no, se preserva el avance.
        CASE
          WHEN s ? 'completed' THEN COALESCE((s->>'completed')::boolean, false)
          ELSE COALESCE((v_prev_stages -> (s->>'id') ->> 'completed')::boolean, false)
        END,
        CASE
          WHEN s ? 'completed_at' THEN NULLIF(s->>'completed_at', '')::timestamptz
          ELSE (v_prev_stages -> (s->>'id') ->> 'completed_at')::timestamptz
        END,
        CASE
          WHEN s ? 'completed_by_id' THEN NULLIF(s->>'completed_by_id', '')
          ELSE v_prev_stages -> (s->>'id') ->> 'completed_by_id'
        END,
        NULLIF(s->>'responsible_id', ''),
        NULLIF(s->>'responsible_name', ''),
        p_product_id,
        now(),
        now()
      FROM jsonb_array_elements(p_stages) AS s;
    END IF;
  END IF;
END;
$$;

-- Permisos: sólo usuarios autenticados pueden invocarla. Se revoca también de
-- `anon` explícitamente porque Supabase, vía ALTER DEFAULT PRIVILEGES, otorga
-- EXECUTE a anon/authenticated en cada función nueva del schema public, y el
-- REVOKE FROM public no alcanza a esos grants directos.
REVOKE ALL ON FUNCTION public.replace_product_children(text, jsonb, jsonb, jsonb) FROM public;
REVOKE ALL ON FUNCTION public.replace_product_children(text, jsonb, jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.replace_product_children(text, jsonb, jsonb, jsonb) TO authenticated;

COMMIT;

-- ============================================================
-- Verificación (solo lectura)
-- ============================================================

-- Debe devolver exactamente una fila, con 4 argumentos.
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'replace_product_children';
