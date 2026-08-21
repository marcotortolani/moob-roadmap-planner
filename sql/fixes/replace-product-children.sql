-- ============================================================================
-- DATA-01 — Reemplazo atómico de hijos de un producto (milestones + custom_urls)
-- ----------------------------------------------------------------------------
-- Contexto: el cliente hacía delete()+insert() de milestones y custom_urls sin
-- transacción. Si el insert fallaba, el producto quedaba sin hijos de forma
-- permanente y la mutación reportaba éxito. Esta función mueve el borrado y la
-- reinserción a una única transacción de Postgres: o se aplica todo, o nada.
--
-- Idempotente: CREATE OR REPLACE. SECURITY DEFINER con search_path fijado para
-- evitar secuestro de resolución de nombres. GRANT a authenticated para poder
-- invocarla vía supabase.rpc() con la anon/auth key (RLS del producto ya se
-- valida antes, en el UPDATE/INSERT del propio producto).
--
-- NOTA de tipos: id y product_id son TEXT en el esquema (Prisma cuid), y las
-- fechas son TIMESTAMP(3) sin zona. Se respetan esos tipos aquí.
--
-- NO ejecutar a mano contra la base: lo aplica el orquestador antes de deployar.
-- ============================================================================

-- Semántica de los parámetros de hijos:
--   NULL            → no tocar ese conjunto (no borra ni inserta)
--   '[]'::jsonb     → reemplazar por vacío (borra todos los hijos)
--   [ {...}, ... ]  → reemplazar por esos hijos (borra + inserta)
CREATE OR REPLACE FUNCTION public.replace_product_children(
  p_product_id text,
  p_milestones jsonb DEFAULT NULL,
  p_custom_urls jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Autorización explícita: sólo ADMIN/USER pueden modificar hijos, mismo
  -- criterio que la policy RLS de products (INSERT/UPDATE = ADMIN+USER). Al ser
  -- SECURITY DEFINER esta función bypassa RLS, así que sin este chequeo un
  -- GUEST/BLOCKED/anon con un JWT válido podría invocarla directo por rpc().
  -- auth.uid() lee el claim del JWT de la request (no cambia con SECURITY DEFINER).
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
END;
$$;

-- Permisos: sólo usuarios autenticados pueden invocarla. Se revoca también de
-- `anon` explícitamente porque Supabase, vía ALTER DEFAULT PRIVILEGES, otorga
-- EXECUTE a anon/authenticated en cada función nueva del schema public, y el
-- REVOKE FROM public no alcanza a esos grants directos.
REVOKE ALL ON FUNCTION public.replace_product_children(text, jsonb, jsonb) FROM public;
REVOKE ALL ON FUNCTION public.replace_product_children(text, jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.replace_product_children(text, jsonb, jsonb) TO authenticated;
