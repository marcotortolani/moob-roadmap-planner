/**
 * Tipos y schemas del mailing por grupos y eventos (Fase 3).
 *
 * Espejo de `sql/migrations/003-mailing.sql`. No importa nada de React ni de
 * Supabase: se usa tanto en el cliente (admin de mailing) como en el server
 * (endpoint de notificación).
 */

import { z } from 'zod'

/** Eventos que pueden disparar un mail. Coincide con el CHECK de la base. */
export const MAIL_EVENTS = [
  'STAGE_COMPLETED',
  'ALL_STAGES_COMPLETED',
  'READY_FOR_PRODUCTION',
  'PRODUCT_LIVE',
  'MILESTONE_REMINDER',
] as const

export type MailEvent = (typeof MAIL_EVENTS)[number]

/** Eventos que dispara la app en Fase 3 (PRODUCT_LIVE sigue por su flujo viejo). */
export const NOTIFIABLE_EVENTS = [
  'STAGE_COMPLETED',
  'ALL_STAGES_COMPLETED',
  'READY_FOR_PRODUCTION',
] as const

export type NotifiableEvent = (typeof NOTIFIABLE_EVENTS)[number]

/** Etiquetas en español para la UI de administración y el historial. */
export const MAIL_EVENT_LABELS: Record<MailEvent, string> = {
  STAGE_COMPLETED: 'Ítem del checklist completado',
  ALL_STAGES_COMPLETED: 'Checklist completo',
  READY_FOR_PRODUCTION: 'Pedido de pase a producción',
  PRODUCT_LIVE: 'Producto en producción',
  MILESTONE_REMINDER: 'Recordatorio de inicio de etapa',
}

export interface MailGroup {
  id: string
  name: string
  description: string | null
  isSystem: boolean
}

export interface MailGroupMember {
  id: string
  groupId: string
  userId: string | null
  email: string | null
  name: string | null
}

export interface MailRule {
  id: string
  event: MailEvent
  groupId: string
  enabled: boolean
  /** null = la regla aplica a productos de cualquier tipo. */
  productTypeId: string | null
}

export interface MailRecipient {
  email: string
  name: string
}

export interface MailLogEntry {
  id: string
  event: MailEvent
  productId: string | null
  productName: string | null
  stageName: string | null
  recipients: MailRecipient[]
  status: 'SENT' | 'ERROR'
  error: string | null
  triggeredById: string | null
  createdAt: Date
}

/**
 * Miembro tal como lo carga el ADMIN: o un usuario de la app, o un mail externo.
 * Se valida con un discriminante explícito para que el formulario no pueda
 * mandar las dos cosas a la vez ni ninguna.
 */
export const MailGroupMemberSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('user'),
    userId: z.string().min(1, 'Elegí un usuario.'),
  }),
  z.object({
    kind: z.literal('external'),
    email: z
      .string()
      .min(1, 'El email es obligatorio.')
      .email('Ingresá un email válido.'),
    name: z
      .string()
      .trim()
      .max(120, 'El nombre no puede superar los 120 caracteres.')
      .optional()
      .or(z.literal('')),
  }),
])

export type MailGroupMemberInput = z.infer<typeof MailGroupMemberSchema>

/** Alta/edición de un grupo desde la pantalla de administración. */
export const MailGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre es obligatorio.')
    .max(80, 'El nombre no puede superar los 80 caracteres.'),
  description: z
    .string()
    .trim()
    .max(300, 'La descripción no puede superar los 300 caracteres.')
    .optional()
    .or(z.literal('')),
})

export type MailGroupInput = z.infer<typeof MailGroupSchema>

/** Body del endpoint `POST /api/emails/notify-event`. */
export const NotifyEventSchema = z.object({
  event: z.enum(NOTIFIABLE_EVENTS),
  productId: z.string().min(1),
  stageId: z.string().min(1).optional(),
  comment: z.string().trim().max(1000).optional(),
})

export type NotifyEventInput = z.infer<typeof NotifyEventSchema>

export interface NotifyEventResponse {
  sent: number
  /** true si no había reglas o miembros configurados (no-op silencioso). */
  skipped?: boolean
}
