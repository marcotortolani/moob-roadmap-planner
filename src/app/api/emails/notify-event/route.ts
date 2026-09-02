/**
 * Notificación por evento (Fase 3 — mailing por grupos).
 *
 * Endpoint único para los tres eventos nuevos:
 *   STAGE_COMPLETED       — se completó una etapa del checklist.
 *   ALL_STAGES_COMPLETED  — se completó la última etapa pendiente.
 *   READY_FOR_PRODUCTION  — pedido formal de pase a PROD (botón explícito).
 *
 * Seguridad (mismo criterio que `send-product-live`):
 *   - Sesión validada con `getUser()` contra el Auth server.
 *   - Rol ADMIN o USER.
 *   - Chequeo de origen (CSRF) y rate limit por usuario.
 *   - El body solo trae ids: **todo el contenido del mail se relee de la base**
 *     con el service role. Para STAGE_COMPLETED se verifica que la etapa esté
 *     realmente completada en la base antes de mandar nada.
 *
 * Si no hay reglas activas o los grupos están vacíos, es un no-op silencioso
 * (200 con `{ sent: 0, skipped: true }`): la app no se rompe por no tener el
 * mailing configurado.
 */

import { NextRequest, NextResponse } from 'next/server'
import {
  createServerSupabaseClient,
  createAdminSupabaseClient,
} from '@/lib/supabase/server'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { isSameOrigin, csrfRejected } from '@/lib/csrf'
import { getCountryName, getLanguageName } from '@/lib/format-helpers'
import {
  NotifyEventSchema,
  type MailGroupMember,
  type MailRule,
} from '@/lib/mailing'
import { resolveRecipients } from '@/lib/mailing/resolve-recipients'
import { sendEventEmail } from '@/lib/mailing/send-event-email'

/** Fila mínima de etapa que necesita el mail. */
interface StageRow {
  id: string
  name: string
  completed: boolean
  sort_order: number
}

export async function POST(request: NextRequest) {
  try {
    // 1. CSRF: solo peticiones del propio origen.
    if (!isSameOrigin(request)) {
      const rejection = csrfRejected()
      return NextResponse.json(
        { error: rejection.error },
        { status: rejection.status },
      )
    }

    // 2. Sesión válida.
    const supabase = await createServerSupabaseClient()
    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !authUser) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    // 3. Rol ADMIN o USER (los mismos que pueden mover el checklist).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: currentUser } = await (supabase as any)
      .from('users')
      .select('id, role, first_name, last_name, email')
      .eq('auth_user_id', authUser.id)
      .single()

    if (!currentUser || !['ADMIN', 'USER'].includes(currentUser.role)) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    // 4. Rate limit por usuario.
    const rateLimit = checkRateLimit(
      `notify-event:${currentUser.id}`,
      RATE_LIMITS.mailEvent,
    )
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes' },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        },
      )
    }

    // 5. Body: solo ids + comentario opcional.
    const parsed = NotifyEventSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Body inválido' }, { status: 400 })
    }
    const { event, productId, stageId, comment } = parsed.data

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminSupabaseClient() as any

    // 6. Producto real desde la base (nunca desde el body).
    const { data: product, error: productError } = await admin
      .from('products')
      .select(
        'id, name, operator, country, language, product_type_id, productive_url, vercel_demo_url, wp_content_prod_url, chatbot_url',
      )
      .eq('id', productId)
      .single()

    if (productError || !product) {
      return NextResponse.json(
        { error: 'Producto no encontrado' },
        { status: 404 },
      )
    }

    // 6b. URLs custom del producto (una x fila en custom_urls).
    const { data: customUrlsData } = await admin
      .from('custom_urls')
      .select('label, url')
      .eq('product_id', productId)
    const customUrls = (customUrlsData ?? []) as Array<{
      label: string
      url: string
    }>

    // 7. Checklist real del producto.
    const { data: stagesData } = await admin
      .from('product_stages')
      .select('id, name, completed, sort_order')
      .eq('product_id', productId)
      .order('sort_order', { ascending: true })

    const stages: StageRow[] = stagesData ?? []

    // 8. Verificación del evento contra el estado real de la base.
    //    Si no se cumple, se corta en silencio (200): puede ser una carrera con
    //    el update optimista del cliente, no un error que valga la pena mostrar.
    let stageName: string | null = null

    if (event === 'STAGE_COMPLETED') {
      const stage = stages.find((s) => s.id === stageId)
      if (!stage || !stage.completed) {
        console.warn(
          `[Mailing] STAGE_COMPLETED ignorado: la etapa ${stageId} no figura completada.`,
        )
        return NextResponse.json({ sent: 0, skipped: true })
      }
      stageName = stage.name
    }

    if (event === 'ALL_STAGES_COMPLETED') {
      const allCompleted =
        stages.length > 0 && stages.every((s) => s.completed === true)
      if (!allCompleted) {
        console.warn(
          `[Mailing] ALL_STAGES_COMPLETED ignorado: el producto ${productId} todavía tiene etapas pendientes.`,
        )
        return NextResponse.json({ sent: 0, skipped: true })
      }
    }

    // 9. Reglas activas del evento (el filtro fino lo hace la lógica pura).
    const { data: rulesData } = await admin
      .from('mail_rules')
      .select('id, event, group_id, enabled, product_type_id')
      .eq('event', event)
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

    if (rules.length === 0) {
      return NextResponse.json({ sent: 0, skipped: true })
    }

    // 10. Miembros de los grupos alcanzados.
    const groupIds = [...new Set(rules.map((r) => r.groupId))]
    const { data: membersData } = await admin
      .from('mail_group_members')
      .select('id, group_id, user_id, email, name')
      .in('group_id', groupIds)

    const members: MailGroupMember[] = (membersData ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (m: any): MailGroupMember => ({
        id: m.id,
        groupId: m.group_id,
        userId: m.user_id ?? null,
        email: m.email ?? null,
        name: m.name ?? null,
      }),
    )

    // 11. Emails de los miembros que son usuarios de la app.
    const userIds = members
      .map((m) => m.userId)
      .filter((id): id is string => !!id)

    let users: Array<{ id: string; email: string; name: string | null }> = []
    if (userIds.length > 0) {
      const { data: usersData } = await admin
        .from('users')
        .select('id, email, first_name, last_name, role')
        .in('id', userIds)
        .neq('role', 'BLOCKED')

      users = (usersData ?? []).map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (u: any) => ({
          id: u.id,
          email: u.email,
          name:
            `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() || u.email,
        }),
      )
    }

    const recipients = resolveRecipients({
      rules,
      members,
      users,
      event,
      productTypeId: product.product_type_id ?? null,
    })

    if (recipients.length === 0) {
      return NextResponse.json({ sent: 0, skipped: true })
    }

    // 12. Envío.
    const actorName =
      `${currentUser.first_name ?? ''} ${currentUser.last_name ?? ''}`.trim() ||
      currentUser.email

    const result = await sendEventEmail({
      event,
      recipients,
      stageName,
      pendingStages: stages.filter((s) => !s.completed).map((s) => s.name),
      totalStages: stages.length,
      completedByName: actorName,
      requestedByName: actorName,
      comment: comment || null,
      product: {
        name: product.name,
        operator: product.operator,
        country: getCountryName(product.country),
        language: getLanguageName(product.language),
        productiveUrl: product.productive_url,
        vercelDemoUrl: product.vercel_demo_url,
        wpContentProdUrl: product.wp_content_prod_url,
        chatbotUrl: product.chatbot_url,
        customUrls,
      },
    })

    // 13. Auditoría. `mail_log` no tiene policies de escritura: solo el service
    //     role puede insertar. Un fallo del log nunca rompe la respuesta.
    try {
      await admin.from('mail_log').insert({
        event,
        product_id: product.id,
        product_name: product.name,
        stage_name: stageName,
        recipients,
        status: result.sent > 0 ? 'SENT' : 'ERROR',
        error: result.error ?? null,
        triggered_by_id: currentUser.id,
      })
    } catch (logError) {
      console.error('[Mailing] No se pudo escribir mail_log:', logError)
    }

    return NextResponse.json({ sent: result.sent, failed: result.failed })
  } catch (error) {
    console.error('❌ [Mailing] notify-event falló:', error)
    return NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
}
