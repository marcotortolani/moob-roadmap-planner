'use client'

import { useQuery } from '@tanstack/react-query'
import { createUntypedClient } from '@/lib/supabase/untyped-client'
import { useAuth } from '@/context/auth-context'

export const userKeys = {
  all: ['users'] as const,
  lists: () => [...userKeys.all, 'list'] as const,
}

/** Usuario de la app, reducido a lo que necesita un selector de responsable. */
export interface AppUserOption {
  id: string
  name: string
  email: string
  avatarUrl: string | null
}

async function fetchAppUsers(): Promise<AppUserOption[]> {
  const supabase = createUntypedClient()
  const { data, error } = await supabase
    .from('users')
    .select('id, email, first_name, last_name, avatar_url')
    .order('first_name', { ascending: true })

  if (error) {
    console.error('Error fetching users:', error)
    throw new Error(error.message)
  }

  return (data || []).map((u) => ({
    id: u.id,
    name:
      `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() || u.email,
    email: u.email,
    avatarUrl: u.avatar_url ?? null,
  }))
}

/**
 * Listado de usuarios para asignar responsables de etapas.
 * Cambia muy poco, así que se cachea agresivamente.
 */
export function useAppUsers() {
  const { loading: authLoading, user } = useAuth()

  return useQuery({
    queryKey: [...userKeys.lists(), user?.id],
    queryFn: fetchAppUsers,
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    enabled: !authLoading && !!user,
  })
}
