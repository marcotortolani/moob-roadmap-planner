import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { logAuditEvent } from '@/lib/audit-logger'

// SEC-13: validar el body contra los enums reales para que un usuario
// autenticado no pueda falsificar registros de auditoría arbitrarios.
const AUDIT_ACTIONS = [
  'USER_DELETED',
  'USER_ROLE_CHANGED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_REQUESTED',
  'INVITATION_SENT',
  'INVITATION_REVOKED',
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'PRODUCT_DELETED',
] as const

const AUDIT_RESOURCE_TYPES = ['user', 'product', 'invitation', 'auth'] as const

// SEC-13: limitar el tamaño de metadata para evitar abusos de almacenamiento.
const MAX_METADATA_BYTES = 4096

const AuditLogSchema = z.object({
  action: z.enum(AUDIT_ACTIONS),
  resourceType: z.enum(AUDIT_RESOURCE_TYPES),
  resourceId: z.string().max(200).optional(),
  metadata: z
    .record(z.string(), z.unknown())
    .optional()
    .refine(
      (m) => !m || JSON.stringify(m).length <= MAX_METADATA_BYTES,
      { message: 'metadata demasiado grande' }
    ),
})

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient()

    // SEC-06: getUser() valida el token contra el Auth server (no getSession()).
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()

    if (!authUser) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    const parsed = AuditLogSchema.safeParse(await request.json())
    if (!parsed.success) {
      // SEC-13: devolver códigos reales, no siempre 200.
      return NextResponse.json(
        { error: 'Datos de auditoría inválidos' },
        { status: 400 }
      )
    }

    const { action, resourceType, resourceId, metadata } = parsed.data

    // actor_id and actor_email come from the verified session — never from the body
    await logAuditEvent({
      action,
      resourceType,
      resourceId,
      actorId: authUser.id,
      actorEmail: authUser.email,
      metadata,
    })

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500 }
    )
  }
}
