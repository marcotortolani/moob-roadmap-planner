import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSameOrigin, csrfRejected } from '@/lib/csrf'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    const { error, status } = csrfRejected()
    return NextResponse.json({ error }, { status })
  }

  try {
    const supabase = await createServerSupabaseClient()

    // SEC-06: getUser() valida el token contra el Auth server (no getSession()).
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()

    if (!authUser) {
      return NextResponse.json(
        { error: 'No autenticado' },
        { status: 401 }
      )
    }

    // Get current user
    const { data: currentUser } = await supabase
      .from('users')
      .select('id, role')
      .eq('auth_user_id', authUser.id)
      .single()

    // Check if user is admin
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'No autorizado. Solo administradores pueden revocar invitaciones.' },
        { status: 403 }
      )
    }

    // Rate limit: 30 revocations per hour per admin
    const rateLimit = checkRateLimit(`revoke-invitation:${currentUser.id}`, RATE_LIMITS.invitationRevoke)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Demasiadas solicitudes. Espera ${rateLimit.retryAfterSeconds} segundos.` },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
      )
    }

    // Parse request body
    const body = await request.json()
    const { invitationId } = body

    if (!invitationId) {
      return NextResponse.json(
        { error: 'ID de invitación requerido' },
        { status: 400 }
      )
    }

    // Update invitation status to REVOKED
    const { error } = await supabase
      .from('invitations')
      .update({ status: 'REVOKED' })
      .eq('id', invitationId)
      .eq('status', 'PENDING') // Only revoke pending invitations

    if (error) {
      return NextResponse.json(
        { error: 'Error al revocar invitación' },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Invitación revocada exitosamente',
    })
  } catch (error) {
    console.error('Revoke invitation error:', error)
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500 }
    )
  }
}
