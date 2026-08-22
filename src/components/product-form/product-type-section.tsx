import type { Control } from 'react-hook-form'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ProductFormData, ProductType } from '@/lib/types'

interface ProductTypeSectionProps {
  control: Control<ProductFormData>
  productTypes: ProductType[]
  isLoading: boolean
  /** true cuando se está editando un producto existente. */
  isEditing: boolean
  onTypeChange: (productTypeId: string) => void
}

/**
 * Selector de tipo de producto. El tipo define qué campos de URL se muestran y
 * qué plantilla de etapas se precarga al crear.
 */
export function ProductTypeSection({
  control,
  productTypes,
  isLoading,
  isEditing,
  onTypeChange,
}: ProductTypeSectionProps) {
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium">Tipo de Producto</h3>
      <FormField
        control={control}
        name="productTypeId"
        render={({ field }) => {
          const selectedType = productTypes.find((t) => t.id === field.value)

          return (
            <FormItem>
              <FormLabel>Tipo</FormLabel>
              <Select
                value={field.value || ''}
                onValueChange={onTypeChange}
                disabled={isLoading || productTypes.length === 0}
              >
                <FormControl>
                  <SelectTrigger aria-label="Tipo de producto">
                    <SelectValue
                      placeholder={
                        isLoading
                          ? 'Cargando tipos...'
                          : 'Selecciona un tipo de producto'
                      }
                    />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {productTypes.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormDescription>
                {selectedType?.description
                  ? selectedType.description
                  : isEditing
                    ? 'Cambiar el tipo no modifica el checklist actual del producto.'
                    : 'Al elegir un tipo se precarga su checklist de etapas, editable antes de guardar.'}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )
        }}
      />
    </div>
  )
}
