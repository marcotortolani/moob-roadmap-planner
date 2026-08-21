import { NextRequest, NextResponse } from 'next/server'
import { acceptInvitation } from '@/lib/email/send-invitation'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { isSameOrigin, csrfRejected } from '@/lib/csrf'

export async function POST(request: NextRequest) {
  // CSRF: la aceptación se dispara desde el propio signup (mismo origen).
  if (!isSameOrigin(request)) {
    const { error, status } = csrfRejected()
    return NextResponse.json({ success: false, message: error }, { status })
  }

  try {
    const body = await request.json()
    const { token } = body

    if (!token || typeof token !== 'string') {
      return NextResponse.json(
        { success: false, message: 'Token es requerido' },
        { status: 400 }
      )
    }

    // SEC-05/SEC-06: validar el token real contra el Auth server (getUser)
    // y usar SU identidad para asignar el rol; nunca datos del body.
    const supabase = await createServerSupabaseClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user || !user.email) {
      return NextResponse.json(
        { success: false, message: 'No autenticado' },
        { status: 401 }
      )
    }

    const result = await acceptInvitation(token, user.id, user.email)

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: result.message },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Invitación aceptada exitosamente',
    })
  } catch (error) {
    console.error('Error accepting invitation:', error)
    return NextResponse.json(
      { success: false, message: 'Error al aceptar la invitación' },
      { status: 500 }
    )
  }
}
