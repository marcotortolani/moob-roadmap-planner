import { ArrowDown, ArrowUp, ListChecks, PlusCircle, Trash2 } from 'lucide-react'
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
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAppUsers } from '@/hooks/queries'
import type { ProductFormData } from '@/lib/types'

/** Valor especial del select de responsable: escribir un nombre a mano. */
const FREE_TEXT_VALUE = '__free_text__'
/** Valor especial del select de responsable: sin responsable asignado. */
const NONE_VALUE = '__none__'

interface ProductStagesSectionProps {
  form: UseFormReturn<ProductFormData>
  stageFields: UseFieldArrayReturn<ProductFormData, 'stages'>['fields']
  onAppendStage: () => void
  onRemoveStage: (index: number) => void
  onMoveStage: (from: number, to: number) => void
  /** Nombre del tipo elegido, para el texto de ayuda. */
  productTypeName?: string
  /**
   * Carga la plantilla del tipo elegido. Sólo se ofrece con el checklist
   * vacío, para no pisar etapas ya cargadas.
   */
  onLoadTemplate?: () => void
}

/**
 * Editor del checklist de etapas dentro del formulario: agregar, renombrar,
 * reordenar (botones arriba/abajo), eliminar y asignar responsable
 * (usuario de la app o texto libre).
 *
 * El estado de completado NO se edita acá: eso vive en el detalle del producto.
 */
export function ProductStagesSection({
  form,
  stageFields,
  onAppendStage,
  onRemoveStage,
  onMoveStage,
  productTypeName,
  onLoadTemplate,
}: ProductStagesSectionProps) {
  const { data: users = [] } = useAppUsers()

  const handleResponsibleChange = (index: number, value: string) => {
    if (value === NONE_VALUE) {
      form.setValue(`stages.${index}.responsibleId`, null)
      form.setValue(`stages.${index}.responsibleName`, null)
      return
    }

    if (value === FREE_TEXT_VALUE) {
      form.setValue(`stages.${index}.responsibleId`, null)
      form.setValue(`stages.${index}.responsibleName`, '')
      return
    }

    const selected = users.find((u) => u.id === value)
    form.setValue(`stages.${index}.responsibleId`, value)
    form.setValue(`stages.${index}.responsibleName`, selected?.name ?? null)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <ListChecks className="h-5 w-5" aria-hidden="true" />
        <h3 className="text-lg font-medium">Checklist de Etapas</h3>
        {stageFields.length > 0 && (
          <Badge variant="default">{stageFields.length}</Badge>
        )}
      </div>

      {stageFields.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {productTypeName
            ? `El tipo "${productTypeName}" no trae etapas precargadas. Añadí las que necesites.`
            : 'Elegí un tipo de producto para precargar su plantilla, o añadí etapas a mano.'}
        </p>
      ) : null}

      {stageFields.length === 0 && onLoadTemplate && productTypeName && (
        <Button type="button" variant="outline" size="sm" onClick={onLoadTemplate}>
          <ListChecks className="mr-2 h-4 w-4" />
          Cargar plantilla de &quot;{productTypeName}&quot;
        </Button>
      )}

      {stageFields.map((item, index) => {
        const responsibleId = form.watch(`stages.${index}.responsibleId`)
        const responsibleName = form.watch(`stages.${index}.responsibleName`)
        // Modo texto libre: sin usuario asignado pero con un nombre escrito
        // (incluye el string vacío que deja el propio selector).
        const isFreeText = !responsibleId && responsibleName !== null && responsibleName !== undefined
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
            <div className="grid flex-1 gap-4 grid-cols-1 sm:grid-cols-2">
              <FormField
                control={form.control}
                name={`stages.${index}.name`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Etapa {index + 1}{' '}
                      <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Ej: Diseñar el portal"
                        aria-label={`Nombre de la etapa ${index + 1}`}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormItem>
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
                    control={form.control}
                    name={`stages.${index}.responsibleName`}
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

            <div className="flex flex-col gap-1">
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={index === 0}
                  onClick={() => onMoveStage(index, index - 1)}
                  aria-label={`Subir la etapa ${index + 1}`}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={index === stageFields.length - 1}
                  onClick={() => onMoveStage(index, index + 1)}
                  aria-label={`Bajar la etapa ${index + 1}`}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 self-end"
                onClick={() => onRemoveStage(index)}
                aria-label={`Eliminar la etapa ${index + 1}`}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </div>
        )
      })}

      <Button type="button" variant="outline" size="sm" onClick={onAppendStage}>
        <PlusCircle className="mr-2 h-4 w-4" />
        Añadir Etapa
      </Button>
    </div>
  )
}
