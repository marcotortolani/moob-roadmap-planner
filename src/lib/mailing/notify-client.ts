/**
 * Disparador de mails por evento desde el cliente (Fase 3).
 *
 * Fire-and-forget: el mailing es un efecto secundario del flujo principal
 * (marcar una etapa, pedir el pase a PROD). Si el envío falla, se loguea en
 * consola y listo — nunca revierte la mutación ni le muestra un error al
 * usuario, salvo que la pantalla decida hacerlo (el botón "Solicitar pase a
 * PROD" sí muestra el resultado, porque es una acción explícita).
 */

import type { NotifiableEvent, NotifyEventResponse } from './types'

export interface NotifyMailEventInput {
  event: NotifiableEvent
  productId: string
  /** Solo para STAGE_COMPLETED. */
  stageId?: string
  /** Solo para READY_FOR_PRODUCTION. */
  comment?: string
}

/**
 * Llama a `POST /api/emails/notify-event`.
 *
 * Devuelve `null` si algo falló (red, 4xx, 5xx): quien la llama decide si eso
 * amerita un toast o si simplemente se ignora.
 */
export async function notifyMailEvent(
  input: NotifyMailEventInput,
): Promise<NotifyEventResponse | null> {
  try {
    const response = await fetch('/api/emails/notify-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })

    if (!response.ok) {
      console.warn(
        `[Mailing] ${input.event} devolvió ${response.status}; no se envió el aviso.`,
      )
      return null
    }

    return (await response.json()) as NotifyEventResponse
  } catch (error) {
    console.warn(`[Mailing] ${input.event} no se pudo notificar:`, error)
    return null
  }
}
