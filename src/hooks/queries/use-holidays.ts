'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { parseISO, startOfDay, addDays, differenceInDays, format } from 'date-fns'
import type { Holiday, HolidayFormData } from '@/lib/types'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/auth-context'

/**
 * Query Keys for Holidays
 */
export const holidayKeys = {
  all: ['holidays'] as const,
  lists: () => [...holidayKeys.all, 'list'] as const,
  list: (year?: number) => [...holidayKeys.lists(), year] as const,
}

/**
 * Fetch all holidays, optionally filtered by year
 */
async function fetchHolidays(year?: number): Promise<Holiday[]> {
  const supabase = createClient()
  let query = supabase
    .from('holidays')
    .select('*')
    .order('date', { ascending: true })

  // Filter by year if provided.
  // Se filtra por strings date-only (la columna `date` guarda 'yyyy-MM-dd'). Antes
  // usaba `new Date(year,...).toISOString()`, que traduce los límites al huso del
  // USUARIO: en América (UTC-) el 1/01 se traducía a `YYYY-01-01T0N:00:00Z` y el
  // feriado del 1/01 (guardado 00:00) quedaba EXCLUIDO. Con strings date-only el
  // rango es correcto en cualquier zona.
  if (year) {
    query = query.gte('date', `${year}-01-01`).lte('date', `${year}-12-31`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching holidays:', error)
    throw new Error(error.message)
  }

  // Transform to match Holiday type
  return (data || []).map((holiday) => ({
    ...holiday,
    // Parse dates and normalize to start of day to avoid timezone issues
    date: startOfDay(parseISO(holiday.date)),
  })) as Holiday[]
}

/**
 * Hook to fetch all holidays.
 * Waits for auth to initialize (same reason as useProducts).
 *
 * ✅ SPRINT 6.2: Optimized staleTime for holiday data (1 hour)
 * Holidays are nearly static - they rarely change once created.
 * Long staleTime reduces unnecessary refetches.
 */
export function useHolidays(year?: number) {
  const { loading: authLoading, user } = useAuth()

  return useQuery({
    queryKey: [...holidayKeys.list(year), user?.id],
    queryFn: () => fetchHolidays(year),
    staleTime: 60 * 60 * 1000, // 1 hour (Sprint 6.2 - was 5 minutes)
    gcTime: 2 * 60 * 60 * 1000, // 2 hours cache
    enabled: !authLoading && !!user,
  })
}

/**
 * Create a new holiday (or range of holidays if endDate is provided)
 */
async function createHoliday(
  holidayData: HolidayFormData,
): Promise<Holiday | Holiday[]> {
  const supabase = createClient()
  // If endDate is provided, create multiple holidays (one per day in range)
  if (holidayData.endDate) {
    const startDate = startOfDay(holidayData.date)
    const endDate = startOfDay(holidayData.endDate)
    const daysDiff = differenceInDays(endDate, startDate)

    // Generate all dates in the range
    const holidaysToInsert = []
    for (let i = 0; i <= daysDiff; i++) {
      const currentDate = addDays(startDate, i)
      holidaysToInsert.push({
        id: crypto.randomUUID(),
        // Date-only string (no time/zone): sending an ISO instant shifted the
        // holiday to the previous day in UTC+ zones because local midnight
        // falls on the day before in UTC (DATA-06).
        date: format(currentDate, 'yyyy-MM-dd'),
        name: holidayData.name,
      })
    }

    // Upsert all holidays at once; skip days that already exist so a single
    // pre-existing date doesn't fail the whole batch against the UNIQUE
    // constraint on `date` (DB-05).
    const { data, error } = await supabase
      .from('holidays')
      .upsert(holidaysToInsert, { onConflict: 'date', ignoreDuplicates: true })
      .select()

    if (error) {
      console.error('Error creating holidays:', error)
      throw new Error(error.message)
    }

    // Return only the holidays that were actually inserted (upsert with
    // ignoreDuplicates returns just the new rows).
    return (data || []).map((h) => ({
      ...h,
      date: startOfDay(parseISO(h.date)),
    })) as Holiday[]
  }

  // Single holiday creation (original behavior)
  const newId = crypto.randomUUID()

  const { data, error } = await supabase
    .from('holidays')
    .insert({
      id: newId,
      // Date-only string to avoid the UTC day-shift (DATA-06).
      date: format(holidayData.date, 'yyyy-MM-dd'),
      name: holidayData.name,
    })
    .select()
    .single()

  if (error) {
    console.error('Error creating holiday:', error)
    throw new Error(error.message)
  }

  return {
    ...data,
    date: startOfDay(parseISO(data.date)),
  } as Holiday
}

/**
 * Hook to create a new holiday (or range of holidays)
 */
export function useCreateHoliday() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: createHoliday,
    onSuccess: (data) => {
      // Invalidate all holiday queries
      queryClient.invalidateQueries({ queryKey: holidayKeys.all })

      // Show different message for single vs multiple holidays.
      // With upsert+ignoreDuplicates, data.length is the real inserted count.
      if (Array.isArray(data)) {
        const added = data.length
        toast({
          title: added > 0 ? 'Éxito' : 'Sin cambios',
          description:
            added > 0
              ? `${added} ${added === 1 ? 'día no laborable agregado' : 'días no laborables agregados'} exitosamente`
              : 'Todos los días del rango ya estaban registrados',
        })
      } else {
        toast({
          title: 'Éxito',
          description: 'Festivo agregado exitosamente',
        })
      }
    },
    onError: (error: Error) => {
      console.error('Error creating holiday:', error)
      toast({
        title: 'Error',
        description: error.message || 'Error al agregar el festivo',
        variant: 'destructive',
      })
    },
  })
}

/**
 * Update an existing holiday in place (atomic edit).
 * Editing a single holiday updates the same row, so it never destroys the
 * original and never collides with the UNIQUE `date` constraint (DATA-03).
 */
async function updateHoliday({
  id,
  data,
}: {
  id: string
  data: HolidayFormData
}): Promise<Holiday> {
  const supabase = createClient()
  const { data: updated, error } = await supabase
    .from('holidays')
    .update({
      // Date-only string to avoid the UTC day-shift (DATA-06).
      date: format(data.date, 'yyyy-MM-dd'),
      name: data.name,
    })
    .eq('id', id)
    .select()
    .single()

  if (error) {
    console.error('Error updating holiday:', error)
    throw new Error(error.message)
  }

  return {
    ...updated,
    date: startOfDay(parseISO(updated.date)),
  } as Holiday
}

/**
 * Hook to update an existing holiday
 */
export function useUpdateHoliday() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: updateHoliday,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: holidayKeys.all })
      toast({
        title: 'Éxito',
        description: 'Festivo actualizado exitosamente',
      })
    },
    onError: (error: Error) => {
      console.error('Error updating holiday:', error)
      toast({
        title: 'Error',
        description: error.message || 'Error al actualizar el festivo',
        variant: 'destructive',
      })
    },
  })
}

/**
 * Delete a holiday
 */
async function deleteHoliday(id: string): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase
    .from('holidays')
    .delete()
    .eq('id', id)

  if (error) {
    console.error('Error deleting holiday:', error)
    throw new Error(error.message)
  }
}

/**
 * Hook to delete a holiday
 */
export function useDeleteHoliday() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: deleteHoliday,
    onSuccess: () => {
      // Invalidate all holiday queries
      queryClient.invalidateQueries({ queryKey: holidayKeys.all })
      toast({
        title: 'Éxito',
        description: 'Festivo eliminado exitosamente',
      })
    },
    onError: (error: Error) => {
      console.error('Error deleting holiday:', error)
      toast({
        title: 'Error',
        description: error.message || 'Error al eliminar el festivo',
        variant: 'destructive',
      })
    },
  })
}
