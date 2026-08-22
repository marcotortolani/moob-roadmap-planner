'use client'

import { useState, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { DatePicker } from './date-picker'
import { ScrollArea } from './ui/scroll-area'
import { useToast } from '@/hooks/use-toast'
import { Holiday, HolidayFormData, HolidaySchema } from '@/lib/types'
import {
  useHolidays,
  useCreateHoliday,
  useDeleteHoliday,
} from '@/hooks/queries'
import { useUpdateHoliday } from '@/hooks/queries/use-holidays'
import { Trash2, Edit, PlusCircle } from 'lucide-react'
import { format, getYear } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { usePermissionChecks } from '@/lib/rbac/hooks'

function HolidayForm({
  holiday,
  onSave,
  onCancel,
}: {
  holiday?: Holiday | null
  onSave: () => void
  onCancel: () => void
}) {
  const createHoliday = useCreateHoliday()
  const deleteHoliday = useDeleteHoliday()
  const updateHoliday = useUpdateHoliday()
  const form = useForm<HolidayFormData>({
    resolver: zodResolver(HolidaySchema),
    defaultValues: {
      name: holiday?.name || '',
      date: holiday?.date ? new Date(holiday.date) : undefined,
      endDate: undefined,
    },
  })

  const onFormSubmit = async (data: HolidayFormData) => {
    try {
      if (holiday?.id && !data.endDate) {
        // Editing a single holiday: atomic update of the same row so the
        // original is never destroyed by a failed create (DATA-03).
        await updateHoliday.mutateAsync({ id: holiday.id, data })
      } else if (holiday?.id) {
        // Editing turned into a range: create the range first (upsert skips
        // duplicates) and only remove the original if creation succeeded.
        await createHoliday.mutateAsync(data)
        await deleteHoliday.mutateAsync(holiday.id)
      } else {
        // New holiday (or range).
        await createHoliday.mutateAsync(data)
      }

      onSave()
    } catch {
      // Mutations already surface the error via toast; keep the form open.
    }
  }

  const isSubmitting =
    createHoliday.isPending ||
    deleteHoliday.isPending ||
    updateHoliday.isPending

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onFormSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nombre del Feriado</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="date"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Fecha de Inicio</FormLabel>
              <DatePicker value={field.value} onChange={field.onChange} />
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="endDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Fecha de Fin{' '}
                <span className="text-muted-foreground text-xs">
                  (opcional, para rangos)
                </span>
              </FormLabel>
              <DatePicker value={field.value} onChange={field.onChange} />
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex justify-end gap-2 pr-1">
          <Button
            type="button"
            variant="default"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Form>
  )
}

export function HolidayManagementModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean
  onClose: () => void
}) {
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear())

  const { data: holidays = [] } = useHolidays()
  const deleteHoliday = useDeleteHoliday()
  const createHoliday = useCreateHoliday()
  const { canCreateHolidays, canEditHolidays, canDeleteHolidays } =
    usePermissionChecks()

  // Generate years range: 5 years before current year to 10 years after
  const currentYear = new Date().getFullYear()
  const availableYears = useMemo(() => {
    const years: number[] = []
    for (let year = currentYear - 5; year <= currentYear + 10; year++) {
      years.push(year)
    }
    return years
  }, [currentYear])

  const filteredHolidays = useMemo(() => {
    return holidays
      .filter((h) => getYear(h.date) === yearFilter)
      .sort((a, b) => a.date.getTime() - b.date.getTime())
  }, [holidays, yearFilter])

  // Fixed holidays that repeat every year
  const FIXED_HOLIDAYS = [
    { name: 'Año Nuevo', month: 0, day: 1 }, // January 1st
    { name: 'Fin de Año (no laborable/asueto habitual)', month: 11, day: 31 }, // December 31st
  ]

  // Generate fixed holidays for selected year if they don't exist
  const generateFixedHolidays = () => {
    const existingDates = new Set(
      holidays
        .filter((h) => getYear(h.date) === yearFilter)
        .map((h) => format(h.date, 'yyyy-MM-dd')),
    )

    FIXED_HOLIDAYS.forEach((fixedHoliday) => {
      const holidayDate = new Date(
        yearFilter,
        fixedHoliday.month,
        fixedHoliday.day,
      )
      const dateStr = format(holidayDate, 'yyyy-MM-dd')

      // Only create if it doesn't already exist
      if (!existingDates.has(dateStr)) {
        createHoliday.mutate({
          name: fixedHoliday.name,
          date: holidayDate,
        })
      }
    })
  }

  const handleAddNew = () => {
    setEditingHoliday(null)
    setIsFormOpen(true)
  }

  const handleEdit = (holiday: Holiday) => {
    setEditingHoliday(holiday)
    setIsFormOpen(true)
  }

  const handleDelete = (holidayId: string) => {
    deleteHoliday.mutate(holidayId)
  }

  const handleSave = () => {
    setIsFormOpen(false)
    setEditingHoliday(null)
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-xl h-[75vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Gestionar Feriados</DialogTitle>
          <DialogDescription>
            Añade, edita o elimina los feriados del calendario.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 flex flex-col overflow-hidden">
          {isFormOpen ? (
            <HolidayForm
              holiday={editingHoliday}
              onSave={handleSave}
              onCancel={() => setIsFormOpen(false)}
            />
          ) : (
            <div className="flex-1 flex flex-col min-h-0 p-1">
              <div className="flex justify-between items-center mb-4 gap-2">
                <Select
                  value={yearFilter.toString()}
                  onValueChange={(value) => setYearFilter(Number(value))}
                >
                  <SelectTrigger className="w-32">
                    <SelectValue placeholder="Año" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableYears.map((y) => (
                      <SelectItem key={y} value={y.toString()}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {canCreateHolidays &&
                  filteredHolidays.length < FIXED_HOLIDAYS.length && (
                    <Button
                      size="sm"
                      variant="noShadow"
                      onClick={generateFixedHolidays}
                      disabled={createHoliday.isPending}
                      
                    >
                      Generar Feriados Fijos
                    </Button>
                  )}
                {canCreateHolidays && (
                  <Button
                    size="sm"
                    onClick={handleAddNew}
                    className="ml-auto"
                  >
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Añadir Feriado
                  </Button>
                )}
              </div>
              <ScrollArea className="flex-1 -mr-6">
                <div className="space-y-2 pr-6">
                  {filteredHolidays.map((holiday) => (
                    <div
                      key={holiday.id}
                      className="flex items-center justify-between border-2 border-black p-3 bg-neo-gray-light"
                    >
                      <div>
                        <p className="font-semibold">{holiday.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {format(holiday.date, 'PPP', { locale: es })}
                        </p>
                      </div>
                      {(canEditHolidays || canDeleteHolidays) && (
                        <div className="flex items-center gap-2">
                          {canEditHolidays && (
                            <Button
                              variant="default"
                              size="icon"
                              onClick={() => handleEdit(holiday)}
                              className="rounded-sm"
                              aria-label={`Editar feriado ${holiday.name}`}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          )}
                          {canDeleteHolidays && (
                            <Button
                              variant="default"
                              size="icon"
                              onClick={() => handleDelete(holiday.id)}
                              className="text-destructive hover:bg-destructive hover:text-destructive-foreground rounded-sm"
                              aria-label={`Eliminar feriado ${holiday.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {filteredHolidays.length === 0 && (
                    <div className="text-center text-muted-foreground py-10">
                      No hay feriados para el año seleccionado.
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="default" onClick={onClose} className="rounded-sm">
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
