/**
 * Envío de los mails por evento vía SendGrid (Fase 3).
 *
 * Sigue el mismo patrón que `src/lib/sendgrid/service.tsx`: render del template
 * de React Email a HTML y envío secuencial con un delay corto entre mails para
 * no pegarle de golpe a la API.
 *
 * IMPORTANTE: el proveedor activo es **SendGrid** (`SENDGRID_API_KEY`,
 * `SENDGRID_FROM_EMAIL`, `SENDGRID_REPLY_TO`). `src/lib/resend/` quedó como
 * biblioteca de templates; de ahí se reutiliza solo `EmailLayout`.
 */

import * as React from 'react'
import { render } from '@react-email/render'
import { getSendGridClient } from '../sendgrid/client'
import type { MailRecipient, NotifiableEvent } from './types'
import {
  AllStagesCompletedEmail,
  ReadyForProductionEmail,
  StageCompletedEmail,
  type EventEmailProduct,
} from './templates'

const FROM_EMAIL =
  process.env.SENDGRID_FROM_EMAIL ||
  process.env.RESEND_FROM_EMAIL ||
  'noreply@example.com'
const REPLY_TO =
  process.env.SENDGRID_REPLY_TO ||
  process.env.RESEND_REPLY_TO ||
  'support@example.com'

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export interface SendEventEmailParams {
  event: NotifiableEvent
  product: EventEmailProduct
  recipients: MailRecipient[]
  /** STAGE_COMPLETED: nombre de la etapa que se completó. */
  stageName?: string | null
  /** STAGE_COMPLETED: etapas que siguen pendientes, en orden. */
  pendingStages?: string[]
  /** Total de etapas del checklist (ALL_STAGES_COMPLETED). */
  totalStages?: number
  /** Quién marcó la etapa. */
  completedByName?: string | null
  /** READY_FOR_PRODUCTION: quién pide el pase. */
  requestedByName?: string | null
  /** READY_FOR_PRODUCTION: comentario opcional del pedido. */
  comment?: string | null
}

export interface SendEventEmailResult {
  success: boolean
  sent: number
  failed: number
  error?: string
}

/** Asunto de cada evento (español, con el nombre del producto). */
export function buildSubject(
  event: NotifiableEvent,
  productName: string,
  stageName?: string | null,
): string {
  switch (event) {
    case 'STAGE_COMPLETED':
      return `✅ ${productName}: ítem del checklist completado${stageName ? ` — ${stageName}` : ''}`
    case 'ALL_STAGES_COMPLETED':
      return `🎉 ${productName}: checklist completo, listo para producción`
    case 'READY_FOR_PRODUCTION':
      return `🚦 Pedido de pase a producción: ${productName}`
  }
}

function renderTemplate(
  params: SendEventEmailParams,
  recipientName: string,
): React.ReactElement {
  const { event, product } = params

  switch (event) {
    case 'STAGE_COMPLETED':
      return (
        <StageCompletedEmail
          product={product}
          recipientName={recipientName}
          stageName={params.stageName ?? 'Ítem'}
          completedByName={params.completedByName}
          pendingStages={params.pendingStages ?? []}
        />
      )
    case 'ALL_STAGES_COMPLETED':
      return (
        <AllStagesCompletedEmail
          product={product}
          recipientName={recipientName}
          completedByName={params.completedByName}
          totalStages={params.totalStages ?? 0}
        />
      )
    case 'READY_FOR_PRODUCTION':
      return (
        <ReadyForProductionEmail
          product={product}
          recipientName={recipientName}
          requestedByName={params.requestedByName ?? 'Un usuario del equipo'}
          comment={params.comment}
        />
      )
  }
}

/**
 * Manda el mail del evento a cada destinatario.
 *
 * Nunca lanza: devuelve `success: false` con el detalle. El endpoint que la
 * llama traduce eso a una fila de `mail_log` con estado ERROR, sin romperle el
 * flujo al cliente.
 */
export async function sendEventEmail(
  params: SendEventEmailParams,
): Promise<SendEventEmailResult> {
  if (params.recipients.length === 0) {
    return { success: true, sent: 0, failed: 0 }
  }

  try {
    const sendgrid = getSendGridClient()
    const subject = buildSubject(
      params.event,
      params.product.name,
      params.stageName,
    )

    let sent = 0
    let failed = 0
    let lastError: string | undefined

    for (let i = 0; i < params.recipients.length; i++) {
      const recipient = params.recipients[i]

      // Delay corto entre envíos (SendGrid tolera 100 req/s; con esto sobra).
      if (i > 0) await delay(100)

      try {
        const html = await render(renderTemplate(params, recipient.name), {
          pretty: false,
        })

        await sendgrid.send({
          to: recipient.email,
          from: FROM_EMAIL,
          replyTo: REPLY_TO,
          subject,
          html,
        })

        sent++
      } catch (error: unknown) {
        failed++
        lastError = extractError(error)
        console.error(
          `❌ [Mailing] ${params.event} → ${recipient.email}:`,
          lastError,
        )
      }
    }

    console.log(
      `📊 [Mailing] ${params.event}: ${sent} enviados, ${failed} fallidos`,
    )

    return {
      success: failed === 0,
      sent,
      failed,
      error: failed > 0 ? lastError : undefined,
    }
  } catch (error: unknown) {
    const message = extractError(error)
    console.error(`❌ [Mailing] ${params.event} falló por completo:`, message)
    return {
      success: false,
      sent: 0,
      failed: params.recipients.length,
      error: message,
    }
  }
}

/** Mensaje legible de un error de SendGrid (o de cualquier otro). */
function extractError(error: unknown): string {
  const sendgridError = error as {
    response?: { body?: { errors?: Array<{ message?: string }> } }
    message?: string
  }
  return (
    sendgridError?.response?.body?.errors?.[0]?.message ||
    sendgridError?.message ||
    'Error desconocido'
  )
}
