-- ============================================================================
-- DB-03 — Habilitar Row Level Security en las tablas de negocio principales
-- ============================================================================
--
-- Ningún otro script del repo ejecuta explícitamente ENABLE ROW LEVEL SECURITY
-- sobre estas 6 tablas: si el proyecto se recreara desde `prisma migrate deploy`
-- + los scripts de policies, quedarían SIN RLS y abiertas con la anon key.
--
-- Este script es idempotente: ENABLE ROW LEVEL SECURITY no falla si ya está
-- activada. NO crea policies (viven en sus propios scripts); solo garantiza que
-- RLS esté forzada. Sin policies + RLS activada, una tabla queda cerrada por
-- defecto (deny-all), que es el fallo seguro.
--
-- Ejecutar en Supabase SQL Editor. Verificar después con:
--   SELECT tablename, rowsecurity
--   FROM pg_tables
--   WHERE schemaname = 'public'
--     AND tablename IN
--       ('products','milestones','custom_urls','holidays','users','invitations');
-- ============================================================================

BEGIN;

ALTER TABLE public.products     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_urls  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations  ENABLE ROW LEVEL SECURITY;

COMMIT;

-- Verificación (solo lectura)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN
    ('products','milestones','custom_urls','holidays','users','invitations')
ORDER BY tablename;
