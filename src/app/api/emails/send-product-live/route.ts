/**
 * Send Product LIVE Email API Route
 * Called when a product status changes to LIVE
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { sendProductLiveEmail } from '@/lib/sendgrid/service'
import {
  createServerSupabaseClient,
  createAdminSupabaseClient,
} from '@/lib/supabase/server'
import { getCountryName, getLanguageName } from '@/lib/format-helpers'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'

// SEC-04: solo se acepta el id del producto; los datos se leen desde la BD.
const BodySchema = z.object({
  productId: z.string().min(1),
})

export async function POST(request: NextRequest) {
  try {
    // SEC-06: getUser() valida el token contra el Auth server (no getSession()).
    const supabase = await createServerSupabaseClient()
    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !authUser) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    // SEC-04: exigir rol ADMIN o USER (los que pueden mover productos a LIVE).
    // NOTE: cast por database.types.ts placeholder (DB-08, fuera de Fase 0).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: currentUser } = await (supabase as any)
      .from('users')
      .select('id, role')
      .eq('auth_user_id', authUser.id)
      .single()

    if (!currentUser || !['ADMIN', 'USER'].includes(currentUser.role)) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    // SEC-04: rate limit para evitar spam masivo desde el dominio verificado.
    const rateLimit = checkRateLimit(
      `send-product-live:${currentUser.id}`,
      RATE_LIMITS.emailSend
    )
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes' },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        }
      )
    }

    // Validar body
    const parsed = BodySchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'productId es requerido' },
        { status: 400 }
      )
    }
    const { productId } = parsed.data

    // SEC-04: leer los datos reales del producto desde la BD (nunca del body).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminSupabaseClient() as any
    const { data: product, error: productError } = await admin
      .from('products')
      .select('name, productive_url, operator, country, language, status')
      .eq('id', productId)
      .single()

    if (productError || !product) {
      return NextResponse.json(
        { error: 'Producto no encontrado' },
        { status: 404 }
      )
    }

    // Solo notificar productos que realmente están LIVE.
    if (product.status !== 'LIVE') {
      return NextResponse.json(
        { error: 'El producto no está en estado LIVE' },
        { status: 400 }
      )
    }

    // ✅ Safety limit to prevent runaway queries (Sprint 2.4)
    const { data: users, error: userError, count } = await admin
      .from('users')
      .select('email, first_name, last_name, role', { count: 'exact' })
      .neq('role', 'BLOCKED')
      .limit(1000) // Safety limit: max 1000 users per broadcast

    if (userError || !users || users.length === 0) {
      console.error('❌ Failed to fetch users:', userError)
      return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
    }

    if (count && count > 1000) {
      console.warn(
        `⚠️ User count (${count}) exceeds limit (1000). Only first 1000 will receive email.`
      )
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recipients = users.map((u: any) => ({
      email: u.email,
      name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email,
    }))

    const countryName = getCountryName(product.country)
    const languageName = getLanguageName(product.language)

    const result = await sendProductLiveEmail({
      productName: product.name,
      productUrl: product.productive_url ?? undefined,
      operator: product.operator,
      country: countryName,
      language: languageName,
      goLiveDate: new Date(),
      recipients,
    })

    if (!result.success) {
      console.error('❌ Product LIVE emails failed:', result.error)
      return NextResponse.json({ error: 'Error al enviar los emails' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      metadata: result.metadata,
    })
  } catch (error) {
    console.error('❌ Product LIVE email API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
