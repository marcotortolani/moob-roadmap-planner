/**
 * Motor de reglas del mailing: evento → grupos → destinatarios.
 *
 * Todo lo de este archivo es **lógica pura** (sin Supabase, sin red): recibe las
 * filas ya leídas y devuelve la lista final de destinatarios. El I/O vive en el
 * endpoint `src/app/api/emails/notify-event/route.ts`, que es quien lee las
 * tablas con el service role y llama a estas funciones.
 */

import type { MailEvent, MailGroupMember, MailRecipient, MailRule } from './types'

/**
 * ¿Esta regla aplica a este evento y a este tipo de producto?
 *
 * Una regla sin `productTypeId` (NULL en la base) aplica a productos de
 * cualquier tipo. Una regla con tipo solo aplica si el producto es de ese tipo;
 * si el producto no tiene tipo asignado, solo lo alcanzan las reglas generales.
 * Las reglas deshabilitadas nunca aplican.
 */
export function ruleMatches(
  rule: MailRule,
  event: MailEvent,
  productTypeId: string | null,
): boolean {
  if (!rule.enabled) return false
  if (rule.event !== event) return false
  if (rule.productTypeId === null) return true
  return rule.productTypeId === productTypeId
}

/** Reglas activas que aplican al evento + tipo de producto dados. */
export function selectMatchingRules(
  rules: ReadonlyArray<MailRule>,
  event: MailEvent,
  productTypeId: string | null,
): MailRule[] {
  return rules.filter((rule) => ruleMatches(rule, event, productTypeId))
}

/** Ids de grupo (sin repetir) alcanzados por las reglas que matchean. */
export function groupIdsForEvent(
  rules: ReadonlyArray<MailRule>,
  event: MailEvent,
  productTypeId: string | null,
): string[] {
  const ids = new Set<string>()
  for (const rule of selectMatchingRules(rules, event, productTypeId)) {
    ids.add(rule.groupId)
  }
  return [...ids]
}

/** Datos mínimos de un usuario de la app para armar el destinatario. */
export interface MailUserLookup {
  id: string
  email: string
  name: string | null
}

/**
 * Miembros → destinatarios.
 *
 * - Miembro con `userId`: se resuelve contra el mapa de usuarios. Si el usuario
 *   ya no existe (o no tiene email), se descarta en silencio.
 * - Miembro externo: se usa su `email` y, si lo tiene, su `name`.
 * - Sin email utilizable, el miembro se descarta.
 */
export function membersToRecipients(
  members: ReadonlyArray<MailGroupMember>,
  users: ReadonlyArray<MailUserLookup>,
): MailRecipient[] {
  const usersById = new Map(users.map((u) => [u.id, u]))
  const recipients: MailRecipient[] = []

  for (const member of members) {
    if (member.userId) {
      const user = usersById.get(member.userId)
      const email = user?.email?.trim()
      if (!email) continue
      recipients.push({ email, name: user?.name?.trim() || email })
      continue
    }

    const email = member.email?.trim()
    if (!email) continue
    recipients.push({ email, name: member.name?.trim() || email })
  }

  return recipients
}

/**
 * Deduplica por email ignorando mayúsculas/minúsculas y espacios.
 * Gana la primera aparición (así el nombre del usuario de la app le gana al de
 * un externo cargado con el mismo mail más abajo en la lista).
 */
export function dedupeRecipients(
  recipients: ReadonlyArray<MailRecipient>,
): MailRecipient[] {
  const seen = new Set<string>()
  const result: MailRecipient[] = []

  for (const recipient of recipients) {
    const email = recipient.email.trim()
    if (!email) continue

    const key = email.toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    result.push({ email, name: recipient.name?.trim() || email })
  }

  return result
}

/**
 * Resolución completa, en memoria: reglas + miembros + usuarios →
 * lista final de destinatarios únicos.
 */
export function resolveRecipients({
  rules,
  members,
  users,
  event,
  productTypeId,
}: {
  rules: ReadonlyArray<MailRule>
  members: ReadonlyArray<MailGroupMember>
  users: ReadonlyArray<MailUserLookup>
  event: MailEvent
  productTypeId: string | null
}): MailRecipient[] {
  const groupIds = new Set(groupIdsForEvent(rules, event, productTypeId))
  if (groupIds.size === 0) return []

  const relevantMembers = members.filter((m) => groupIds.has(m.groupId))
  return dedupeRecipients(membersToRecipients(relevantMembers, users))
}
