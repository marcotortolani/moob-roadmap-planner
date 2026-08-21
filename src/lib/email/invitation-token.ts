/**
 * Utilidades para tokens de invitación.
 *
 * SEC-03: el token viaja en claro en el enlace del email, pero en la base de
 * datos solo se almacena su hash SHA-256. Así, aunque la fila `invitations`
 * quede expuesta (RLS mal configurada, dump, etc.), el token en claro no puede
 * reconstruirse y el enlace no puede falsificarse.
 */

import { createHash, randomUUID } from 'crypto'

/**
 * Genera un token de invitación en claro (el que va en el enlace del email).
 */
export function generateInvitationToken(): string {
  return randomUUID()
}

/**
 * Calcula el hash SHA-256 (hex) de un token en claro.
 * Es lo único que se guarda/compara contra la columna `invitations.token`.
 */
export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
