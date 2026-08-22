/**
 * Mailing por grupos y eventos (Fase 3) — punto de entrada.
 *
 * Solo re-exporta lo que es seguro importar desde el cliente: tipos, schemas
 * Zod, lógica pura de reglas y el disparador fire-and-forget.
 *
 * El envío real (`send-event-email.tsx`, que toca SendGrid) se importa siempre
 * con su ruta completa desde el server, para que nunca entre al bundle del
 * navegador.
 */

export * from './types'
export * from './resolve-recipients'
export { notifyMailEvent } from './notify-client'
