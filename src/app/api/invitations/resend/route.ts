import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient, createAdminSupabaseClient } from '@/lib/supabase/server'
import { sendInvitationEmail } from '@/lib/sendgrid/service'
import { logAuditEvent, getIpAddress } from '@/lib/audit-logger'
import { isSameOrigin, csrfRejected } from '@/lib/csrf'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import {
  generateInvitationToken,
  hashInvitationToken,
} from '@/lib/email/invitation-token'

// SEC-09: validar que el id es un UUID válido antes de tocar la BD.
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  // SEC-09: verificación de origen (CSRF) para una operación sensible.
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
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    // Get current user (admin check + inviter name)
    const { data: currentUser } = await supabase
      .from('users')
      .select('id, role, first_name, last_name')
      .eq('auth_user_id', authUser.id)
      .single()

    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'No autorizado. Solo administradores pueden reenviar invitaciones.' },
        { status: 403 }
      )
    }

    // SEC-09: rate limit por admin.
    const rateLimit = checkRateLimit(
      `resend-invitation:${currentUser.id}`,
      RATE_LIMITS.invitationSend
    )
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Demasiadas solicitudes. Espera ${rateLimit.retryAfterSeconds} segundos.` },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
      )
    }

    // Parse body
    const body = await request.json()
    const { invitationId } = body

    if (!invitationId || typeof invitationId !== 'string' || !UUID_REGEX.test(invitationId)) {
      return NextResponse.json(
        { error: 'ID de invitación inválido' },
        { status: 400 }
      )
    }

    // Use admin client to bypass RLS
    const adminSupabase = createAdminSupabaseClient()

    // Fetch the invitation
    const { data: invitation, error: fetchError } = await adminSupabase
      .from('invitations')
      .select('id, email, role, status')
      .eq('id', invitationId)
      .single()

    if (fetchError || !invitation) {
      return NextResponse.json(
        { error: 'Invitación no encontrada' },
        { status: 404 }
      )
    }

    // Only allow resending EXPIRED or REVOKED invitations
    if (invitation.status !== 'EXPIRED' && invitation.status !== 'REVOKED') {
      return NextResponse.json(
        { error: 'Solo se pueden reenviar invitaciones expiradas o revocadas' },
        { status: 400 }
      )
    }

    // Generate new token and expiration.
    // SEC-03: el token viaja en claro en el enlace, pero en la BD se guarda su hash.
    const plainToken = generateInvitationToken()
    const hashedToken = hashInvitationToken(plainToken)
    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 7)

    // Update the invitation record
    const { error: updateError } = await adminSupabase
      .from('invitations')
      .update({
        token: hashedToken,
        expires_at: expiresAt.toISOString(),
        status: 'PENDING',
      })
      .eq('id', invitationId)

    if (updateError) {
      console.error('[Resend invitation] Update error:', updateError)
      return NextResponse.json(
        { error: 'Error al actualizar la invitación' },
        { status: 500 }
      )
    }

    const inviteLink = `${process.env.NEXT_PUBLIC_APP_URL}/signup?token=${plainToken}`
    const inviterName =
      currentUser.first_name && currentUser.last_name
        ? `${currentUser.first_name} ${currentUser.last_name}`.trim()
        : 'El administrador'

    // Send invitation email (fire-and-forget — email failure doesn't block the update)
    const emailResult = await sendInvitationEmail({
      email: invitation.email,
      role: invitation.role as 'ADMIN' | 'USER' | 'GUEST',
      inviteLink,
      inviterName,
      expiresAt,
    })

    if (!emailResult.success) {
      console.error('[Resend invitation] Email send failed:', emailResult.error)
    }

    // Audit log (fire-and-forget)
    logAuditEvent({
      action: 'INVITATION_SENT',
      resourceType: 'invitation',
      resourceId: invitationId,
      actorId: currentUser.id,
      actorEmail: authUser.email,
      ipAddress: getIpAddress(request),
      metadata: {
        resent: true,
        email: invitation.email,
        role: invitation.role,
        previousStatus: invitation.status,
        emailSent: emailResult.success,
      },
    })

    // SEC-09: no devolver el token (queda en historiales/logs). El enlace se
    // envía por email; el admin no necesita el token en la respuesta.
    return NextResponse.json({
      success: true,
      emailSent: emailResult.success,
      data: { invitationId },
    })
  } catch (error) {
    console.error('[Resend invitation] Unexpected error:', error)
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500 }
    )
  }
}
