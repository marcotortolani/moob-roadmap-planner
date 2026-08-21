import { createAdminSupabaseClient } from '@/lib/supabase/server'
import type { ActionResult } from '@/lib/errors'
import { success, failure, ValidationError } from '@/lib/errors'
import { sendInvitationEmail } from '@/lib/sendgrid/service'
import {
  generateInvitationToken,
  hashInvitationToken,
} from '@/lib/email/invitation-token'

export async function sendInvitation(
  email: string,
  role: 'ADMIN' | 'USER' | 'GUEST',
  sentById: string,
  inviterName: string
): Promise<ActionResult<{ invitationId: string; inviteLink: string }>> {
  try {
    console.log('📧 [sendInvitation] Starting...', { email, role, sentById })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = createAdminSupabaseClient() as any

    // ✅ OPTIMIZATION: Parallelize both validation queries (Sprint 2.2)
    // Check if user exists AND check for pending invitation in parallel
    console.log('📧 [sendInvitation] Running parallel validation checks...')
    const [userCheckResult, invitationCheckResult] = await Promise.all([
      supabase
        .from('users')
        .select('id')
        .eq('email', email)
        .maybeSingle(),
      supabase
        .from('invitations')
        .select('id')
        .eq('email', email)
        .eq('status', 'PENDING')
        .maybeSingle(),
    ])

    const { data: existingUser, error: userCheckError } = userCheckResult
    const { data: existingInvitation, error: invCheckError } = invitationCheckResult

    console.log('📧 [sendInvitation] Validation results:', {
      existingUser,
      userCheckError,
      existingInvitation,
      invCheckError,
    })

    // Handle validation errors
    if (userCheckError) {
      console.error('📧 [sendInvitation] User check error:', userCheckError)
      return failure(
        new ValidationError('email', 'Error checking user'),
        'Error al verificar el usuario'
      )
    }

    if (invCheckError) {
      console.error('📧 [sendInvitation] Invitation check error:', invCheckError)
      return failure(
        new ValidationError('email', 'Error checking invitation'),
        'Error al verificar la invitación'
      )
    }

    // Validate if user exists
    if (existingUser) {
      console.log('📧 [sendInvitation] User already exists, returning failure')
      return failure(
        new ValidationError('email', 'User already exists'),
        'Este email ya está registrado'
      )
    }

    // Validate if invitation exists
    if (existingInvitation) {
      console.log('📧 [sendInvitation] Pending invitation exists, returning failure')
      return failure(
        new ValidationError('email', 'Invitation already sent'),
        'Ya existe una invitación pendiente para este email'
      )
    }

    // Create invitation record
    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 7) // Expires in 7 days

    // Generate unique ID and token.
    // SEC-03: el token viaja en claro en el enlace, pero en la BD se guarda su
    // hash SHA-256 para que la fila expuesta no permita reconstruir el enlace.
    const invitationId = crypto.randomUUID()
    const plainToken = generateInvitationToken()
    const hashedToken = hashInvitationToken(plainToken)

    console.log('📧 [sendInvitation] Creating invitation record...', { invitationId })
    const { data: invitation, error: invError } = await supabase
      .from('invitations')
      .insert({
        id: invitationId,
        email,
        role,
        token: hashedToken,
        expires_at: expiresAt.toISOString(),
        sent_by_id: sentById,
      })
      .select()
      .single()

    console.log('📧 [sendInvitation] Invitation record result:', { invitationId, invError })

    if (invError) {
      console.error('📧 [sendInvitation] Error creating invitation:', invError)
      throw invError
    }

    // Generate invite link (usa el token en claro, nunca el hash almacenado)
    const inviteLink = `${process.env.NEXT_PUBLIC_APP_URL}/signup?token=${plainToken}`

    // ✅ OPTIMIZATION: inviterName is now passed as parameter (Sprint 2.1)
    // This eliminates the N+1 query that was fetching inviter name here

    // Send invitation email via SendGrid
    // Using fire-and-forget pattern - email failure should not block invitation creation
    console.log('📧 [sendInvitation] Sending email via SendGrid...')
    const emailResult = await sendInvitationEmail({
      email,
      role,
      inviteLink,
      inviterName,
      expiresAt,
    })

    if (!emailResult.success) {
      console.error('❌ Failed to send invitation email:', emailResult.error)
      // DO NOT throw error - invitation was created successfully
      // Admin can still manually share the invite link
    } else {
      console.log('✅ Invitation email sent successfully:', emailResult.emailId)
    }

    console.log('📧 [sendInvitation] Returning success with data:', {
      invitationId: invitation.id,
      inviteLink,
    })

    return success({
      invitationId: invitation.id,
      inviteLink,
    })
  } catch (error) {
    console.error('📧 [sendInvitation] Unexpected error:', error)
    return failure(
      new ValidationError('email', 'Failed to send invitation'),
      'Error al enviar la invitación'
    )
  }
}

export async function validateInvitationToken(
  token: string
): Promise<ActionResult<{ email: string; role: 'ADMIN' | 'USER' | 'GUEST' }>> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = createAdminSupabaseClient() as any

    // SEC-03: en la BD solo vive el hash del token; hasheamos el token en claro
    // recibido antes de compararlo.
    const hashedToken = hashInvitationToken(token)

    const { data: invitation, error } = await supabase
      .from('invitations')
      .select('email, role, expires_at, status')
      .eq('token', hashedToken)
      .single()

    if (error || !invitation) {
      return failure(
        new ValidationError('token', 'Invalid token'),
        'Token de invitación inválido'
      )
    }

    if (invitation.status !== 'PENDING') {
      return failure(
        new ValidationError('token', 'Invitation already used'),
        'Esta invitación ya fue utilizada'
      )
    }

    if (new Date(invitation.expires_at) < new Date()) {
      // Mark as expired
      await supabase
        .from('invitations')
        .update({ status: 'EXPIRED' })
        .eq('token', hashedToken)

      return failure(
        new ValidationError('token', 'Invitation expired'),
        'Esta invitación ha expirado'
      )
    }

    return success({
      email: invitation.email,
      role: invitation.role as 'ADMIN' | 'USER' | 'GUEST',
    })
  } catch (error) {
    console.error('Validate invitation error:', error)
    return failure(
      new ValidationError('token', 'Validation failed'),
      'Error al validar la invitación'
    )
  }
}

/**
 * Acepta una invitación y asigna el rol real al usuario recién creado.
 *
 * SEC-01: el rol NUNCA se confía desde el metadata del signup (el trigger fuerza
 * 'USER'). Aquí se valida el token contra la fila `invitations` y se asigna el
 * rol de esa fila server-side, con el service role.
 *
 * SEC-05: se filtra por status='PENDING' y expires_at > now(), se verifica que
 * se actualizó exactamente 1 fila y que el usuario autenticado corresponde al
 * email invitado.
 *
 * @param token      Token en claro recibido del cliente.
 * @param authUserId `auth.users.id` del usuario autenticado que acepta.
 * @param userEmail  Email del usuario autenticado (verificado con getUser()).
 */
export async function acceptInvitation(
  token: string,
  authUserId: string,
  userEmail: string
): Promise<ActionResult<void>> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = createAdminSupabaseClient() as any

    const hashedToken = hashInvitationToken(token)
    const nowISO = new Date().toISOString()

    // 1. Buscar la invitación válida (pendiente y no expirada) por hash.
    const { data: invitation, error: fetchError } = await supabase
      .from('invitations')
      .select('id, email, role, status, expires_at')
      .eq('token', hashedToken)
      .maybeSingle()

    if (fetchError || !invitation) {
      return failure(
        new ValidationError('token', 'Invalid token'),
        'Token de invitación inválido'
      )
    }

    if (invitation.status !== 'PENDING') {
      return failure(
        new ValidationError('token', 'Invitation not pending'),
        'Esta invitación ya no está disponible'
      )
    }

    if (new Date(invitation.expires_at) < new Date()) {
      return failure(
        new ValidationError('token', 'Invitation expired'),
        'Esta invitación ha expirado'
      )
    }

    // 2. El usuario autenticado debe coincidir con el email invitado (SEC-05).
    if (invitation.email.toLowerCase() !== userEmail.toLowerCase()) {
      return failure(
        new ValidationError('token', 'Email mismatch'),
        'Esta invitación no corresponde a tu cuenta'
      )
    }

    // 3. Asignar el rol real de la invitación al usuario (SEC-01), server-side.
    const { data: updatedUsers, error: roleError } = await supabase
      .from('users')
      .update({ role: invitation.role, updated_at: nowISO })
      .eq('auth_user_id', authUserId)
      .select('id')

    if (roleError || !updatedUsers || updatedUsers.length !== 1) {
      console.error('Accept invitation: role assignment failed', roleError)
      return failure(
        new ValidationError('token', 'Role assignment failed'),
        'No se pudo asignar el rol de la invitación'
      )
    }

    // 4. Marcar ACCEPTED filtrando por estado/expiración y verificando 1 fila (SEC-05).
    const { data: acceptedRows, error: updateError } = await supabase
      .from('invitations')
      .update({
        status: 'ACCEPTED',
        accepted_at: nowISO,
      })
      .eq('token', hashedToken)
      .eq('status', 'PENDING')
      .gt('expires_at', nowISO)
      .select('id')

    if (updateError || !acceptedRows || acceptedRows.length !== 1) {
      console.error('Accept invitation: status update failed', updateError)
      return failure(
        new ValidationError('token', 'Failed to accept'),
        'No se pudo aceptar la invitación'
      )
    }

    return success(undefined)
  } catch (error) {
    console.error('Accept invitation error:', error)
    return failure(
      new ValidationError('token', 'Failed to accept'),
      'Error al aceptar la invitación'
    )
  }
}
