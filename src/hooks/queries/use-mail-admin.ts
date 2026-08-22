'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createUntypedClient } from '@/lib/supabase/untyped-client'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/auth-context'
import type {
  MailEvent,
  MailGroup,
  MailGroupMember,
  MailLogEntry,
  MailRecipient,
  MailRule,
} from '@/lib/mailing'

/**
 * Administración del mailing (Fase 3): grupos, miembros, reglas e historial.
 *
 * Todo pasa por `createUntypedClient()` (ver el comentario de ese archivo) y la
 * seguridad la aplica la RLS de `sql/migrations/003-mailing.sql`: leer requiere
 * sesión, escribir requiere ADMIN, y `mail_log` solo lo lee un ADMIN.
 */

export const mailKeys = {
  all: ['mailing'] as const,
  groups: () => [...mailKeys.all, 'groups'] as const,
  rules: () => [...mailKeys.all, 'rules'] as const,
  log: () => [...mailKeys.all, 'log'] as const,
}

/** Grupo con sus miembros ya resueltos. */
export interface MailGroupWithMembers extends MailGroup {
  members: MailGroupMember[]
}

// ────────────────────────────────────────────────────────────
// Grupos y miembros
// ────────────────────────────────────────────────────────────

async function fetchMailGroups(): Promise<MailGroupWithMembers[]> {
  const supabase = createUntypedClient()
  const { data, error } = await supabase
    .from('mail_groups')
    .select(
      'id, name, description, is_system, members:mail_group_members(id, group_id, user_id, email, name)',
    )
    .order('name', { ascending: true })

  if (error) {
    console.error('Error fetching mail groups:', error)
    throw new Error(error.message)
  }

  return (data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description ?? null,
    isSystem: g.is_system,
    members: (g.members ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (m: any): MailGroupMember => ({
        id: m.id,
        groupId: m.group_id,
        userId: m.user_id ?? null,
        email: m.email ?? null,
        name: m.name ?? null,
      }),
    ),
  }))
}

export function useMailGroups(enabled = true) {
  const { loading: authLoading, user } = useAuth()

  return useQuery({
    queryKey: [...mailKeys.groups(), user?.id],
    queryFn: fetchMailGroups,
    staleTime: 5 * 60 * 1000,
    enabled: enabled && !authLoading && !!user,
  })
}

export interface MailGroupPayload {
  name: string
  description: string | null
}

async function createMailGroup(input: MailGroupPayload): Promise<void> {
  const supabase = createUntypedClient()
  const now = new Date().toISOString()

  const { error } = await supabase.from('mail_groups').insert({
    id: crypto.randomUUID(),
    name: input.name.trim(),
    description: input.description?.trim() || null,
    is_system: false,
    created_at: now,
    updated_at: now,
  })

  if (error) throw new Error(error.message)
}

async function updateMailGroup(
  input: MailGroupPayload & { id: string },
): Promise<void> {
  const supabase = createUntypedClient()

  const { error } = await supabase
    .from('mail_groups')
    .update({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.id)

  if (error) throw new Error(error.message)
}

async function deleteMailGroup(id: string): Promise<void> {
  const supabase = createUntypedClient()
  const { error } = await supabase.from('mail_groups').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export interface AddMailGroupMemberPayload {
  groupId: string
  userId?: string | null
  email?: string | null
  name?: string | null
}

async function addMailGroupMember(
  input: AddMailGroupMemberPayload,
): Promise<void> {
  const supabase = createUntypedClient()
  const now = new Date().toISOString()

  const { error } = await supabase.from('mail_group_members').insert({
    id: crypto.randomUUID(),
    group_id: input.groupId,
    user_id: input.userId || null,
    email: input.email?.trim() || null,
    name: input.name?.trim() || null,
    created_at: now,
    updated_at: now,
  })

  if (error) throw new Error(error.message)
}

async function removeMailGroupMember(id: string): Promise<void> {
  const supabase = createUntypedClient()
  const { error } = await supabase
    .from('mail_group_members')
    .delete()
    .eq('id', id)
  if (error) throw new Error(error.message)
}

// ────────────────────────────────────────────────────────────
// Reglas
// ────────────────────────────────────────────────────────────

async function fetchMailRules(): Promise<MailRule[]> {
  const supabase = createUntypedClient()
  const { data, error } = await supabase
    .from('mail_rules')
    .select('id, event, group_id, enabled, product_type_id')
    .order('event', { ascending: true })

  if (error) {
    console.error('Error fetching mail rules:', error)
    throw new Error(error.message)
  }

  return (data ?? []).map((r) => ({
    id: r.id,
    event: r.event as MailEvent,
    groupId: r.group_id,
    enabled: r.enabled,
    productTypeId: r.product_type_id ?? null,
  }))
}

export function useMailRules(enabled = true) {
  const { loading: authLoading, user } = useAuth()

  return useQuery({
    queryKey: [...mailKeys.rules(), user?.id],
    queryFn: fetchMailRules,
    staleTime: 5 * 60 * 1000,
    enabled: enabled && !authLoading && !!user,
  })
}

export interface MailRulePayload {
  event: MailEvent
  groupId: string
  productTypeId: string | null
}

async function createMailRule(input: MailRulePayload): Promise<void> {
  const supabase = createUntypedClient()
  const now = new Date().toISOString()

  const { error } = await supabase.from('mail_rules').insert({
    id: crypto.randomUUID(),
    event: input.event,
    group_id: input.groupId,
    enabled: true,
    product_type_id: input.productTypeId,
    created_at: now,
    updated_at: now,
  })

  if (error) throw new Error(error.message)
}

async function setMailRuleEnabled(input: {
  id: string
  enabled: boolean
}): Promise<void> {
  const supabase = createUntypedClient()
  const { error } = await supabase
    .from('mail_rules')
    .update({ enabled: input.enabled, updated_at: new Date().toISOString() })
    .eq('id', input.id)

  if (error) throw new Error(error.message)
}

async function deleteMailRule(id: string): Promise<void> {
  const supabase = createUntypedClient()
  const { error } = await supabase.from('mail_rules').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// ────────────────────────────────────────────────────────────
// Historial de envíos
// ────────────────────────────────────────────────────────────

async function fetchMailLog(): Promise<MailLogEntry[]> {
  const supabase = createUntypedClient()
  const { data, error } = await supabase
    .from('mail_log')
    .select(
      'id, event, product_id, product_name, stage_name, recipients, status, error, triggered_by_id, created_at',
    )
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) {
    console.error('Error fetching mail log:', error)
    throw new Error(error.message)
  }

  return (data ?? []).map((l) => ({
    id: l.id,
    event: l.event as MailEvent,
    productId: l.product_id ?? null,
    productName: l.product_name ?? null,
    stageName: l.stage_name ?? null,
    recipients: Array.isArray(l.recipients)
      ? (l.recipients as MailRecipient[])
      : [],
    status: l.status === 'ERROR' ? 'ERROR' : 'SENT',
    error: l.error ?? null,
    triggeredById: l.triggered_by_id ?? null,
    createdAt: new Date(l.created_at),
  }))
}

/** Últimos 50 envíos. Solo devuelve filas si el usuario es ADMIN (RLS). */
export function useMailLog(enabled = true) {
  const { loading: authLoading, user } = useAuth()

  return useQuery({
    queryKey: [...mailKeys.log(), user?.id],
    queryFn: fetchMailLog,
    staleTime: 60 * 1000,
    enabled: enabled && !authLoading && !!user,
  })
}

// ────────────────────────────────────────────────────────────
// Mutaciones (toast + invalidate; nunca refetchQueries)
// ────────────────────────────────────────────────────────────

function useMailMutation<TInput>(
  mutationFn: (input: TInput) => Promise<void>,
  messages: { success: string; error: string },
  queryKey: readonly unknown[],
) {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey })
      toast({
        title: `✓ ${messages.success}`,
        variant: 'success',
      })
    },
    onError: (error: Error) => {
      toast({
        title: `✕ ${messages.error}`,
        description: error.message,
        variant: 'destructive',
      })
    },
  })
}

export function useCreateMailGroup() {
  return useMailMutation<MailGroupPayload>(
    createMailGroup,
    { success: 'Grupo creado', error: 'No se pudo crear el grupo' },
    mailKeys.groups(),
  )
}

export function useUpdateMailGroup() {
  return useMailMutation<MailGroupPayload & { id: string }>(
    updateMailGroup,
    { success: 'Grupo actualizado', error: 'No se pudo actualizar el grupo' },
    mailKeys.groups(),
  )
}

export function useDeleteMailGroup() {
  return useMailMutation<string>(
    deleteMailGroup,
    {
      success: 'Grupo eliminado',
      error: 'No se pudo eliminar el grupo (los de sistema no se borran)',
    },
    mailKeys.all,
  )
}

export function useAddMailGroupMember() {
  return useMailMutation<AddMailGroupMemberPayload>(
    addMailGroupMember,
    {
      success: 'Miembro agregado',
      error: 'No se pudo agregar el miembro (¿ya estaba en el grupo?)',
    },
    mailKeys.groups(),
  )
}

export function useRemoveMailGroupMember() {
  return useMailMutation<string>(
    removeMailGroupMember,
    { success: 'Miembro quitado', error: 'No se pudo quitar el miembro' },
    mailKeys.groups(),
  )
}

export function useCreateMailRule() {
  return useMailMutation<MailRulePayload>(
    createMailRule,
    {
      success: 'Regla creada',
      error: 'No se pudo crear la regla (¿ya existía una igual?)',
    },
    mailKeys.rules(),
  )
}

export function useSetMailRuleEnabled() {
  return useMailMutation<{ id: string; enabled: boolean }>(
    setMailRuleEnabled,
    { success: 'Regla actualizada', error: 'No se pudo actualizar la regla' },
    mailKeys.rules(),
  )
}

export function useDeleteMailRule() {
  return useMailMutation<string>(
    deleteMailRule,
    { success: 'Regla eliminada', error: 'No se pudo eliminar la regla' },
    mailKeys.rules(),
  )
}
