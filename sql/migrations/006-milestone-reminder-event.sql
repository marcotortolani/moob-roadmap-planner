-- ============================================================================
-- Mejoras v1.0 — Evento MILESTONE_REMINDER (recordatorio de inicio de etapa)
-- ----------------------------------------------------------------------------
--
-- Agrega el nuevo evento de mailing `MILESTONE_REMINDER`, que dispara un cron
-- diario (`/api/cron/milestone-reminders`) 1 día hábil antes de la fecha de
-- inicio de cada ETAPA (tabla `milestones`). Los destinatarios son:
--   - el responsable de la etapa (si es usuario de la app), y
--   - el grupo mapeado a este evento vía `mail_rules` (configurable por el
--     ADMIN; por defecto, el grupo "Producto").
--
-- Dos cambios:
--   1. ALTER del CHECK `mail_rules_event_check` para admitir el nuevo evento,
--      conservando los 4 valores ya existentes.
--   2. Seed idempotente de una regla por defecto:
--      MILESTONE_REMINDER → grupo "Producto", activa, para cualquier tipo.
--
-- Idempotente y transaccional (BEGIN/COMMIT). Se puede correr más de una vez.
--
-- Requiere la migración 003 (necesita `mail_rules` y `mail_groups`).
--
-- NO ejecutar a mano contra la base: la aplica el orquestador, no el agente.
-- ============================================================================

BEGIN;

-- ============================================================
-- 1. CHECK del evento: agregar 'MILESTONE_REMINDER'
-- ============================================================
-- Se recrea el constraint con los 4 valores actuales + el nuevo. El nombre del
-- constraint se mantiene para que 003 y 006 converjan al mismo estado.

ALTER TABLE public.mail_rules
  DROP CONSTRAINT IF EXISTS mail_rules_event_check;

ALTER TABLE public.mail_rules
  ADD CONSTRAINT mail_rules_event_check CHECK (
    event IN (
      'STAGE_COMPLETED',
      'ALL_STAGES_COMPLETED',
      'READY_FOR_PRODUCTION',
      'PRODUCT_LIVE',
      'MILESTONE_REMINDER'
    )
  );

-- ============================================================
-- 2. Seed de la regla por defecto
-- ============================================================
-- MILESTONE_REMINDER → "Producto", activa y sin tipo (aplica a todos).
-- Mismo patrón NOT EXISTS que 003 (el UNIQUE es un índice con expresión, así
-- que no se puede usar ON CONFLICT). Idempotente.

INSERT INTO public.mail_rules (event, group_id, enabled, product_type_id)
SELECT 'MILESTONE_REMINDER', g.id, true, NULL
FROM public.mail_groups g
WHERE g.name = 'Producto'
  AND NOT EXISTS (
    SELECT 1 FROM public.mail_rules mr
    WHERE mr.event = 'MILESTONE_REMINDER'
      AND mr.group_id = g.id
      AND mr.product_type_id IS NULL
  );

COMMIT;

-- ============================================================
-- Verificación (solo lectura)
-- ============================================================

-- El CHECK debe incluir los 5 eventos.
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname = 'mail_rules_event_check';

-- Debe existir la regla por defecto MILESTONE_REMINDER → Producto.
SELECT r.event, g.name AS grupo, r.enabled, r.product_type_id
FROM public.mail_rules r
JOIN public.mail_groups g ON g.id = r.group_id
WHERE r.event = 'MILESTONE_REMINDER'
ORDER BY g.name;
