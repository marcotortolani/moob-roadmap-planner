// src/components/product-form.tsx

'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray } from 'react-hook-form'
import { Loader2 } from 'lucide-react'

import {
  ProductFormData,
  ProductSchema,
  Product,
  MilestoneStatus,
  Status,
} from '@/lib/types'
import { STATUS_OPTIONS, DEFAULT_COLORS } from '@/lib/constants'
import {
  normalizeStageOrder,
  productStagesToFormData,
  stagesMatchTemplate,
  templateToStageForm,
} from '@/lib/stages'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/auth-context'
import { useBusinessDaysCalculator } from '@/hooks/use-business-days-calculator'
import {
  useCreateProduct,
  useUpdateProduct,
  useProductTypes,
} from '@/hooks/queries'

import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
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
import {
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { ColorPicker } from './color-picker'
import {
  ProductBasicInfo,
  ProductDatesSection,
  ProductUrlsSection,
  ProductMilestonesSection,
  ProductTypeSection,
  ProductStagesSection,
} from './product-form/index'

export default function ProductForm({ product }: { product?: Product }) {
  const { toast } = useToast()
  const { user } = useAuth()
  const createProduct = useCreateProduct()
  const updateProduct = useUpdateProduct()
  const { data: productTypes = [], isLoading: typesLoading } = useProductTypes()
  // Tipo pendiente de confirmación cuando cambiarlo pisaría un checklist editado.
  const [pendingTypeId, setPendingTypeId] = useState<string | null>(null)

  const isPending = product
    ? updateProduct.isPending
    : createProduct.isPending

  const form = useForm<ProductFormData>({
    resolver: zodResolver(ProductSchema),
    defaultValues: {
      name: product?.name || '',
      operator: product?.operator || '',
      country: product?.country || '',
      language: product?.language || '',
      client: product?.client || '',
      startDate: product?.startDate ? new Date(product.startDate) : undefined,
      endDate: product?.endDate ? new Date(product.endDate) : undefined,
      // Use nullish coalescing for URLs to handle null properly
      productiveUrl: product?.productiveUrl ?? '',
      vercelDemoUrl: product?.vercelDemoUrl ?? '',
      wpContentProdUrl: product?.wpContentProdUrl ?? '',
      chatbotUrl: product?.chatbotUrl ?? '',
      comments: product?.comments || '',
      cardColor: product?.cardColor || DEFAULT_COLORS[0],
      status: (product?.status as Status) || Status.PLANNED,
      productTypeId: product?.productTypeId ?? undefined,
      stages: productStagesToFormData(product?.stages),
      milestones:
        product?.milestones.map((m) => ({
          ...m,
          status: m.status || 'PENDING',
          startDate: new Date(m.startDate),
          endDate: new Date(m.endDate),
        })) || [],
      customUrls: product?.customUrls || [],
    },
  })

  const {
    fields: milestoneFields,
    append: appendMilestone,
    remove: removeMilestone,
  } = useFieldArray({
    control: form.control,
    name: 'milestones',
  })

  const {
    fields: customUrlFields,
    append: appendCustomUrl,
    remove: removeCustomUrl,
  } = useFieldArray({
    control: form.control,
    name: 'customUrls',
  })

  const {
    fields: stageFields,
    append: appendStage,
    remove: removeStage,
    move: moveStage,
    replace: replaceStages,
  } = useFieldArray({
    control: form.control,
    name: 'stages',
  })

  const selectedTypeId = form.watch('productTypeId')
  const selectedType = productTypes.find((t) => t.id === selectedTypeId)

  /** Reemplaza el checklist por la plantilla del tipo indicado. */
  const applyTemplate = (typeId: string) => {
    const type = productTypes.find((t) => t.id === typeId)
    replaceStages(templateToStageForm(type?.stageTemplates))
  }

  /**
   * Cambio de tipo de producto.
   * - Editando un producto existente: sólo cambia el tipo, nunca el checklist.
   * - Creando: precarga la plantilla. Si el usuario ya editó el checklist,
   *   se pide confirmación antes de pisarlo.
   */
  const handleTypeChange = (typeId: string) => {
    if (product) {
      form.setValue('productTypeId', typeId)
      return
    }

    const currentStages = form.getValues('stages') ?? []
    const cameFromTemplate = stagesMatchTemplate(
      currentStages,
      selectedType?.stageTemplates,
    )

    if (currentStages.length > 0 && !cameFromTemplate) {
      setPendingTypeId(typeId)
      return
    }

    form.setValue('productTypeId', typeId)
    applyTemplate(typeId)
  }

  const confirmTypeChange = () => {
    if (!pendingTypeId) return
    form.setValue('productTypeId', pendingTypeId)
    applyTemplate(pendingTypeId)
    setPendingTypeId(null)
  }

  const keepStagesOnTypeChange = () => {
    if (!pendingTypeId) return
    form.setValue('productTypeId', pendingTypeId)
    setPendingTypeId(null)
  }

  // Business days calculator hook
  const {
    dateInputMode,
    businessDaysCount,
    toggleDateInputMode,
    handleBusinessDaysChange,
    handleStartDateChange,
  } = useBusinessDaysCalculator(form, product)

  const onFormSubmit = (data: ProductFormData) => {
    if (!user) {
      toast({
        title: 'No autorizado',
        description: 'Debes iniciar sesión para realizar esta acción.',
        variant: 'destructive',
      })
      return
    }

    // El checklist viaja con el producto: la mutación lo persiste de forma
    // atómica vía `replace_product_children` (ver use-products.ts). El estado
    // de completado no se manda: lo preserva la RPC.
    const { stages, ...productFields } = data

    const productData = {
      ...productFields,
      stages: normalizeStageOrder(
        (stages ?? [])
          .filter((stage) => stage.name.trim().length > 0)
          .map((stage) => ({
            id: stage.id,
            name: stage.name,
            sortOrder: stage.sortOrder,
            responsibleId: stage.responsibleId ?? null,
            responsibleName: stage.responsibleName ?? null,
          })),
      ),
      createdById: user.id,
      updatedById: user.id,
    }

    if (product) {
      // Update existing product
      updateProduct.mutate(
        {
          id: product.id,
          ...productData,
        },
        {
          onSuccess: () => {
            // Wait a bit to show the toast before closing
            setTimeout(() => {
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
            }, 500)
          },
          onError: () => {
            // Don't close on error so user can fix issues
          },
        }
      )
    } else {
      // Create new product - productData is already validated by Zod schema
      createProduct.mutate(productData, {
        onSuccess: () => {
          // Wait a bit to show the toast before closing
          setTimeout(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
          }, 500)
        },
        onError: () => {
          // Don't close on error so user can fix issues
        },
      })
    }
  }

  return (
    <>
      <SheetHeader className="px-6 pt-6">
        <SheetTitle>
          {product ? 'Editar Producto' : 'Crear Nuevo Producto'}
        </SheetTitle>
        <SheetDescription>
          {product
            ? 'Actualiza los detalles de tu producto.'
            : 'Completa el formulario para añadir un nuevo producto al roadmap.'}
        </SheetDescription>
      </SheetHeader>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onFormSubmit)}
          className="space-y-8 px-6 pb-6"
        >
          <ProductBasicInfo control={form.control} />

          <Separator className="bg-black" style={{ height: '2px' }} />

          <ProductTypeSection
            control={form.control}
            productTypes={productTypes}
            isLoading={typesLoading}
            isEditing={!!product}
            onTypeChange={handleTypeChange}
          />

          <ProductDatesSection
            control={form.control}
            watch={form.watch}
            dateInputMode={dateInputMode}
            businessDaysCount={businessDaysCount}
            onToggleDateInputMode={toggleDateInputMode}
            onBusinessDaysChange={handleBusinessDaysChange}
            onStartDateChange={handleStartDateChange}
          />

          <Separator className="bg-black" style={{ height: '2px' }} />

          <ProductMilestonesSection
            form={form}
            milestoneFields={milestoneFields}
            onAppendMilestone={() =>
              appendMilestone({
                name: '',
                startDate: new Date(),
                endDate: new Date(),
                status: MilestoneStatus.PENDING,
                responsibleId: null,
                responsibleName: null,
              })
            }
            onRemoveMilestone={removeMilestone}
          />

          <Separator className="bg-black" style={{ height: '2px' }} />

          <ProductStagesSection
            form={form}
            stageFields={stageFields}
            productTypeName={selectedType?.name}
            onLoadTemplate={
              selectedTypeId
                ? () => applyTemplate(selectedTypeId)
                : undefined
            }
            onAppendStage={() =>
              appendStage({
                name: '',
                sortOrder: stageFields.length,
                completed: false,
                completedAt: null,
                completedById: null,
                responsibleId: null,
                responsibleName: null,
              })
            }
            onRemoveStage={removeStage}
            onMoveStage={moveStage}
          />

          <Separator className="bg-black" style={{ height: '2px' }} />

          <ProductUrlsSection
            control={form.control}
            customUrlFields={customUrlFields}
            onAppendCustomUrl={() => appendCustomUrl({ label: '', url: '' })}
            onRemoveCustomUrl={removeCustomUrl}
            visibleUrlFields={selectedType ? selectedType.urlFields : null}
          />

          <Separator className="bg-black" style={{ height: '2px' }} />

          <div className="space-y-4">
            <h3 className="text-lg font-medium">Estado y Apariencia</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Status <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger aria-label="Estado del producto">
                          <SelectValue placeholder="Selecciona un estado" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {STATUS_OPTIONS.map((opt) => (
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
              <FormField
                control={form.control}
                name="cardColor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Color de Tarjeta</FormLabel>
                    <FormControl>
                      <ColorPicker
                        value={field.value}
                        onChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="comments"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Comentarios</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Añade comentarios o notas relevantes sobre el producto."
                      className="resize-none"
                      {...field}
                      aria-label="Comentarios sobre el producto"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <SheetFooter>
            <Button type="submit" disabled={isPending} className="min-w-[160px]">
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {product ? 'Actualizando...' : 'Creando...'}
                </>
              ) : (
                product ? 'Actualizar Producto' : 'Crear Producto'
              )}
            </Button>
          </SheetFooter>
        </form>
      </Form>

      {/* Confirmación al cambiar de tipo con un checklist ya editado */}
      <AlertDialog
        open={!!pendingTypeId}
        onOpenChange={(open) => {
          if (!open) setPendingTypeId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reemplazar el checklist?</AlertDialogTitle>
            <AlertDialogDescription>
              Ya editaste el checklist de este producto. Podés reemplazarlo por
              la plantilla del nuevo tipo o cambiar el tipo conservando el
              checklist actual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              onClick={keepStagesOnTypeChange}
            >
              Conservar checklist
            </Button>
            <AlertDialogAction type="button" onClick={confirmTypeChange}>
              Usar la plantilla
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
