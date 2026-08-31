import { PlusCircle, Trash2 } from 'lucide-react'
import type { UseFieldArrayReturn, UseFormReturn } from 'react-hook-form'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DatePicker } from '@/components/date-picker'
import { MILESTONE_STATUS_OPTIONS } from '@/lib/constants'
import { useAppUsers } from '@/hooks/queries'
import type { ProductFormData } from '@/lib/types'

/** Valor especial del select de responsable: escribir un nombre a mano. */
const FREE_TEXT_VALUE = '__free_text__'
/** Valor especial del select de responsable: sin responsable asignado. */
const NONE_VALUE = '__none__'

interface ProductMilestonesSectionProps {
  form: UseFormReturn<ProductFormData>
  milestoneFields: UseFieldArrayReturn<ProductFormData, 'milestones'>['fields']
  onAppendMilestone: () => void
  onRemoveMilestone: (index: number) => void
}

export function ProductMilestonesSection({
  form,
  milestoneFields,
  onAppendMilestone,
  onRemoveMilestone,
}: ProductMilestonesSectionProps) {
  const { control } = form
  const { data: users = [] } = useAppUsers()

  const handleResponsibleChange = (index: number, value: string) => {
    if (value === NONE_VALUE) {
      form.setValue(`milestones.${index}.responsibleId`, null)
      form.setValue(`milestones.${index}.responsibleName`, null)
      return
    }

    if (value === FREE_TEXT_VALUE) {
      form.setValue(`milestones.${index}.responsibleId`, null)
      form.setValue(`milestones.${index}.responsibleName`, '')
      return
    }

    const selected = users.find((u) => u.id === value)
    form.setValue(`milestones.${index}.responsibleId`, value)
    form.setValue(`milestones.${index}.responsibleName`, selected?.name ?? null)
  }

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium">Etapas del Proyecto</h3>
      {milestoneFields.map((item, index) => {
        const responsibleId = form.watch(`milestones.${index}.responsibleId`)
        const responsibleName = form.watch(`milestones.${index}.responsibleName`)
        // Modo texto libre: sin usuario asignado pero con un nombre escrito
        // (incluye el string vacío que deja el propio selector).
        const isFreeText =
          !responsibleId &&
          responsibleName !== null &&
          responsibleName !== undefined
        const selectValue = responsibleId
          ? responsibleId
          : isFreeText
            ? FREE_TEXT_VALUE
            : NONE_VALUE

        return (
          <div
            key={item.id}
            className="flex items-end gap-2 rounded-md border p-4 relative"
          >
            <div className="grid flex-1 gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-4">
              <FormField
                control={control}
                name={`milestones.${index}.name`}
                render={({ field }) => (
                  <FormItem className="sm:col-span-2 md:col-span-1">
                    <FormLabel>Nombre de la Etapa</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        aria-label={`Nombre de la etapa ${index + 1}`}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={control}
                name={`milestones.${index}.startDate`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Inicio Etapa</FormLabel>
                    <DatePicker
                      value={field.value}
                      onChange={field.onChange}
                      aria-label={`Fecha de inicio de la etapa ${index + 1}`}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={control}
                name={`milestones.${index}.endDate`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Fin Etapa</FormLabel>
                    <DatePicker
                      value={field.value}
                      onChange={field.onChange}
                      aria-label={`Fecha de fin de la etapa ${index + 1}`}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={control}
                name={`milestones.${index}.status`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Estado Etapa</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger aria-label={`Estado de la etapa ${index + 1}`}>
                          <SelectValue placeholder="Estado" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {MILESTONE_STATUS_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormItem className="sm:col-span-2 md:col-span-4">
                <FormLabel>Responsable</FormLabel>
                <Select
                  value={selectValue}
                  onValueChange={(value) =>
                    handleResponsibleChange(index, value)
                  }
                >
                  <FormControl>
                    <SelectTrigger
                      aria-label={`Responsable de la etapa ${index + 1}`}
                    >
                      <SelectValue placeholder="Sin responsable" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>Sin responsable</SelectItem>
                    {users.map((user) => (
                      <SelectItem key={user.id} value={user.id}>
                        {user.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={FREE_TEXT_VALUE}>
                      Otro (texto libre)
                    </SelectItem>
                  </SelectContent>
                </Select>
                {isFreeText && (
                  <FormField
                    control={control}
                    name={`milestones.${index}.responsibleName`}
                    render={({ field }) => (
                      <FormControl>
                        <Input
                          value={field.value ?? ''}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          name={field.name}
                          placeholder="Nombre del responsable externo"
                          className="mt-2"
                          aria-label={`Responsable externo de la etapa ${index + 1}`}
                        />
                      </FormControl>
                    )}
                  />
                )}
              </FormItem>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onRemoveMilestone(index)}
              aria-label={`Eliminar etapa ${index + 1}`}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        )
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onAppendMilestone}
      >
        <PlusCircle className="mr-2 h-4 w-4" />
        Añadir Etapa
      </Button>
    </div>
  )
}
