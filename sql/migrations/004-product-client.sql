-- ============================================================================
-- Mejoras v1.0 — Campo "cliente" en productos
-- ============================================================================
--
-- Agrega la columna opcional `client` (text, nullable) a la tabla `products`.
-- Pensada sobre todo para productos genéricos (que no tienen operador), pero
-- disponible para todos los productos. Va acompañada en la app de hacer
-- OPCIONALES los campos operator / country / language (que en la DB siguen
-- siendo NOT NULL text: la app guarda '' cuando el usuario los deja vacíos,
-- por lo que esta migración NO los toca).
--
-- Idempotente y transaccional (BEGIN/COMMIT, `ADD COLUMN IF NOT EXISTS`).
-- Se puede correr más de una vez sin efectos secundarios.
--
-- IMPORTANTE: esta migración la aplica el orquestador (humano) en el SQL Editor
-- de Supabase o vía psql. El agente NO la ejecuta.
--
-- Ejecutar en Supabase SQL Editor (o vía psql) como un único script.
-- ============================================================================

BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS client text;

COMMENT ON COLUMN public.products.client IS
  'Cliente del producto (texto libre, opcional). Útil sobre todo para productos genéricos sin operador.';

COMMIT;

-- ----------------------------------------------------------------------------
-- Verificación (read-only): confirma que la columna existe y es nullable.
-- ----------------------------------------------------------------------------
SELECT
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'products'
  AND column_name = 'client';
