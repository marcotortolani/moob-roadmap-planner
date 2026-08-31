/**
 * Cron diario — Recordatorio de inicio de ETAPA (MILESTONE_REMINDER).
 *
 * Manda un mail 1 DÍA HÁBIL ANTES de la fecha de inicio de cada etapa
 * (tabla `milestones`). "1 día hábil antes" se resuelve corriendo el cron todos
 * los días hábiles y avisando de las etapas cuyo inicio cae en el PRÓXIMO día
 * hábil (`getNextBusinessDay(hoy)`), salteando fines de semana y feriados.
 *
 * Destinatarios de cada etapa:
 *   - El RESPONSABLE de la etapa, si `responsible_id` resuelve a un usuario de
 *     la app con email.
 *   - Los destinatarios del evento `MILESTONE_REMINDER` según las `mail_rules`
 *     activas y el tipo de producto (grupo configurable por el ADMIN; por
 *     defecto "Producto").
 * Se deduplica por email (case-insensitive).
 *
 * Seguridad: igual que `keep-alive` — `Authorization: Bearer ${CRON_SECRET}`.
 * El middleware deja pasar `/api/cron/*` (no hay sesión de Supabase acá).
 *
 * Robusto: el fallo de UNA etapa no aborta las demás; cada una se loguea en
 * `mail_log` (SENT/ERROR). No-op silencioso si no hay etapas para el día.
 */

import { NextRequest, NextResponse } from 'next/server'
import * as React from 'react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { render } from '@react-email/render'
import { createAdminSupabaseClient } from '@/lib/supabase/server'
import { getSendGridClient } from '@/lib/sendgrid/client'
import { getCountryName, getLanguageName } from '@/lib/format-helpers'
import { getNextBusinessDay, isBusinessDay } from '@/lib/business-days'
import type { Holiday } from '@/lib/types'
import {
  resolveRecipients,
  type MailGroupMember,
  type MailRecipient,
  type MailRule,
} from '@/lib/mailing'
import { MilestoneReminderEmail } from '@/lib/mailing/templates'

const FROM_EMAIL =
  process.env.SENDGRID_FROM_EMAIL ||
  process.env.RESEND_FROM_EMAIL ||
  'noreply@example.com'
const REPLY_TO =
  process.env.SENDGRID_REPLY_TO ||
  process.env.RESEND_REPLY_TO ||
  'support@example.com'

const EVENT = 'MILESTONE_REMINDER' as const

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface UserLookup {
  id: string
  email: string
  name: string | null
}

interface ProductRow {
  id: string
  name: string
  operator: string
  country: string
  language: string
  product_type_id: string | null
  productive_url: string | null
  wp_content_prod_url: string | null
  chatbot_url: string | null
}

interface MilestoneRow {
  id: string
  name: string
  start_date: string
  responsible_id: string | null
  responsible_name: string | null
  product_id: string
}

export async function GET(request: NextRequest) {
  try {
    // 1. Auth por Bearer (mismo patrón que keep-alive).
    const cronSecret = process.env.CRON_SECRET
    if (!cronSecret) {
      console.error('❌ [MilestoneReminders] CRON_SECRET no configurado')
      return NextResponse.json(
        { error: 'Cron secret not configured' },
        { status: 500 },
      )
    }
    if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
      console.warn('⚠️ [MilestoneReminders] Petición no autorizada')
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminSupabaseClient() as any

    // 2. Feriados → días hábiles.
    const { data: holidaysData } = await admin.from('holidays').select('*')
    const holidays: Holiday[] = (holidaysData ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (h: any): Holiday => ({
        id: h.id,
        name: h.name,
        date: new Date(h.date),
      }),
    )

    const today = new Date()

    // Solo corremos en día hábil: en fin de semana o feriado el cron es no-op
    // (así, aunque el workflow dispare de más, no se duplican avisos).
    if (!isBusinessDay(today, holidays)) {
      return NextResponse.json({ processed: 0, sent: 0, skipped: true })
    }

    // "1 día hábil antes" = avisar hoy de lo que arranca el próximo día hábil.
    const target = getNextBusinessDay(today, holidays)
    const targetKey = format(target, 'yyyy-MM-dd')

    // 3. Etapas que arrancan el día objetivo. Se filtra por date-only (las fechas
    // de etapa se guardan como 'yyyy-MM-dd'), sin toISOString(): así el rango no
    // depende del huso del runtime y no puede excluir la etapa por el offset.
    const { data: milestonesData } = await admin
      .from('milestones')
      .select('id, name, start_date, responsible_id, responsible_name, product_id')
      .gte('start_date', targetKey)
      .lte('start_date', `${targetKey}T23:59:59.999`)

    const milestones: MilestoneRow[] = (milestonesData ?? []).filter(
      (m: MilestoneRow) => m.start_date.slice(0, 10) === targetKey,
    )

    if (milestones.length === 0) {
      return NextResponse.json({ processed: 0, sent: 0 })
    }

    // 4. Productos de esas etapas.
    const productIds = [...new Set(milestones.map((m) => m.product_id))]
    const { data: productsData } = await admin
      .from('products')
      .select(
        'id, name, operator, country, language, product_type_id, productive_url, wp_content_prod_url, chatbot_url',
      )
      .in('id', productIds)
    const productsById = new Map<string, ProductRow>(
      (productsData ?? []).map((p: ProductRow) => [p.id, p]),
    )

    // 5. Reglas activas del evento + miembros de sus grupos.
    const { data: rulesData } = await admin
      .from('mail_rules')
      .select('id, event, group_id, enabled, product_type_id')
      .eq('event', EVENT)
      .eq('enabled', true)

    const rules: MailRule[] = (rulesData ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (r: any): MailRule => ({
        id: r.id,
        event: r.event,
        groupId: r.group_id,
        enabled: r.enabled,
        productTypeId: r.product_type_id ?? null,
      }),
    )

    let members: MailGroupMember[] = []
    if (rules.length > 0) {
      const groupIds = [...new Set(rules.map((r) => r.groupId))]
      const { data: membersData } = await admin
        .from('mail_group_members')
        .select('id, group_id, user_id, email, name')
        .in('group_id', groupIds)
      members = (membersData ?? []).map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (m: any): MailGroupMember => ({
          id: m.id,
          groupId: m.group_id,
          userId: m.user_id ?? null,
          email: m.email ?? null,
          name: m.name ?? null,
        }),
      )
    }

    // 6. Usuarios de la app necesarios: responsables de etapa + miembros-usuario.
    const responsibleIds = milestones
      .map((m) => m.responsible_id)
      .filter((id): id is string => !!id)
    const memberUserIds = members
      .map((m) => m.userId)
      .filter((id): id is string => !!id)
    const userIds = [...new Set([...responsibleIds, ...memberUserIds])]

    const usersById = new Map<string, UserLookup>()
    if (userIds.length > 0) {
      const { data: usersData } = await admin
        .from('users')
        .select('id, email, first_name, last_name, role')
        .in('id', userIds)
        .neq('role', 'BLOCKED')
      for (const u of usersData ?? []) {
        usersById.set(u.id, {
          id: u.id,
          email: u.email,
          name:
            `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() || u.email,
        })
      }
    }
    const memberUsers = [...usersById.values()]

    // 7. Un mail por etapa. Cada etapa se procesa y loguea de forma aislada.
    const sendgrid = getSendGridClient()
    const startDateLabel = format(target, "d 'de' MMMM 'de' yyyy", { locale: es })

    let processed = 0
    let totalSent = 0

    for (const milestone of milestones) {
      const product = productsById.get(milestone.product_id)
      if (!product) continue
      processed++

      try {
        // Destinatarios = responsable (si es usuario con email) ∪ grupo del evento.
        const responsibleUser = milestone.responsible_id
          ? usersById.get(milestone.responsible_id)
          : undefined

        const groupRecipients = resolveRecipients({
          rules,
          members,
          users: memberUsers,
          event: EVENT,
          productTypeId: product.product_type_id ?? null,
        })

        const rawRecipients: MailRecipient[] = []
        if (responsibleUser?.email) {
          rawRecipients.push({
            email: responsibleUser.email,
            name: responsibleUser.name || responsibleUser.email,
          })
        }
        rawRecipients.push(...groupRecipients)

        // Dedupe por email (case-insensitive); gana el responsable (va primero).
        const seen = new Set<string>()
        const recipients: MailRecipient[] = []
        for (const r of rawRecipients) {
          const email = r.email?.trim()
          if (!email) continue
          const key = email.toLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          recipients.push({ email, name: r.name?.trim() || email })
        }

        if (recipients.length === 0) continue

        const emailProduct = {
          name: product.name,
          operator: product.operator,
          country: getCountryName(product.country),
          language: getLanguageName(product.language),
          productiveUrl: product.productive_url,
          wpContentProdUrl: product.wp_content_prod_url,
          chatbotUrl: product.chatbot_url,
        }
        const responsibleLabel =
          responsibleUser?.name || milestone.responsible_name || null
        const subject = `⏰ Recordatorio: la etapa "${milestone.name}" de ${product.name} arranca el ${startDateLabel}`

        let sent = 0
        let lastError: string | undefined
        for (let i = 0; i < recipients.length; i++) {
          const recipient = recipients[i]
          if (i > 0) await delay(100)
          try {
            const html = await render(
              React.createElement(MilestoneReminderEmail, {
                product: emailProduct,
                recipientName: recipient.name,
                milestoneName: milestone.name,
                startDateLabel,
                responsibleName: responsibleLabel,
              }),
              { pretty: false },
            )
            await sendgrid.send({
              to: recipient.email,
              from: FROM_EMAIL,
              replyTo: REPLY_TO,
              subject,
              html,
            })
            sent++
          } catch (error) {
            lastError = extractError(error)
            console.error(
              `❌ [MilestoneReminders] ${milestone.name} → ${recipient.email}:`,
              lastError,
            )
          }
        }

        totalSent += sent

        // Log de auditoría (nunca rompe el flujo).
        try {
          await admin.from('mail_log').insert({
            event: EVENT,
            product_id: product.id,
            product_name: product.name,
            stage_name: milestone.name,
            recipients,
            status: sent > 0 ? 'SENT' : 'ERROR',
            error: sent > 0 ? null : (lastError ?? 'No se envió ningún mail'),
            triggered_by_id: null,
          })
        } catch (logError) {
          console.error(
            '[MilestoneReminders] No se pudo escribir mail_log:',
            logError,
          )
        }
      } catch (error) {
        // Un fallo inesperado de una etapa no debe abortar las demás.
        const message = extractError(error)
        console.error(
          `❌ [MilestoneReminders] Falló la etapa ${milestone.id}:`,
          message,
        )
        try {
          await admin.from('mail_log').insert({
            event: EVENT,
            product_id: milestone.product_id,
            product_name: product?.name ?? null,
            stage_name: milestone.name,
            recipients: [],
            status: 'ERROR',
            error: message,
            triggered_by_id: null,
          })
        } catch {
          /* noop: el log no puede romper el cron */
        }
      }
    }

    console.log(
      `📊 [MilestoneReminders] ${processed} etapas procesadas, ${totalSent} mails enviados (${targetKey}).`,
    )
    return NextResponse.json({ processed, sent: totalSent })
  } catch (error) {
    console.error('❌ [MilestoneReminders] Falló el cron:', error)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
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
