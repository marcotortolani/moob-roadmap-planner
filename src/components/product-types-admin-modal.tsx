'use client'

import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Lock,
  Pencil,
  PlusCircle,
  Trash2,
} from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { PRODUCT_URL_FIELDS } from '@/lib/constants'
import type { ProductType } from '@/lib/types'
import {
  useProductTypes,
  useCreateProductType,
  useUpdateProductType,
  useDeleteProductType,
  type StageTemplateInput,
} from '@/hooks/queries'

interface TypeFormState {
  name: string
  description: string
  urlFields: string[]
  stageTemplates: StageTemplateInput[]
}

const EMPTY_FORM: TypeFormState = {
  name: '',
  description: '',
  urlFields: ['productiveUrl'],
  stageTemplates: [],
}

function typeToFormState(type: ProductType): TypeFormState {
  return {
    name: type.name,
    description: type.description ?? '',
    urlFields: [...type.urlFields],
    stageTemplates: type.stageTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      sortOrder: t.sortOrder,
    })),
  }
}

/**
 * Administración de tipos de producto y sus plantillas del checklist (solo ADMIN).
 *
 * Los tipos de sistema (`isSystem`) se pueden editar pero no borrar: la RLS lo
 * impide y acá el botón queda deshabilitado con un tooltip que lo explica.
 */
export function ProductTypesAdminModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean
  onClose: () => void
}) {
  const { data: productTypes = [], isLoading } = useProductTypes()
  const createType = useCreateProductType()
  const updateType = useUpdateProductType()
  const deleteType = useDeleteProductType()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [formState, setFormState] = useState<TypeFormState>(EMPTY_FORM)
  const [typeToDelete, setTypeToDelete] = useState<ProductType | null>(null)

  const isSaving = createType.isPending || updateType.isPending

  const openCreateForm = () => {
    setEditingId(null)
    setFormState(EMPTY_FORM)
    setIsFormOpen(true)
  }

  const openEditForm = (type: ProductType) => {
    setEditingId(type.id)
    setFormState(typeToFormState(type))
    setIsFormOpen(true)
  }

  const closeForm = () => {
    setIsFormOpen(false)
    setEditingId(null)
    setFormState(EMPTY_FORM)
  }

  const toggleUrlField = (field: string, checked: boolean) => {
    setFormState((prev) => ({
      ...prev,
      urlFields: checked
        ? [...prev.urlFields, field]
        : prev.urlFields.filter((f) => f !== field),
    }))
  }

  const updateStageName = (index: number, name: string) => {
    setFormState((prev) => ({
      ...prev,
      stageTemplates: prev.stageTemplates.map((s, i) =>
        i === index ? { ...s, name } : s,
      ),
    }))
  }

  const addStage = () => {
    setFormState((prev) => ({
      ...prev,
      stageTemplates: [
        ...prev.stageTemplates,
        { name: '', sortOrder: prev.stageTemplates.length },
      ],
    }))
  }

  const removeStage = (index: number) => {
    setFormState((prev) => ({
      ...prev,
      stageTemplates: prev.stageTemplates.filter((_, i) => i !== index),
    }))
  }

  const moveStage = (from: number, to: number) => {
    setFormState((prev) => {
      if (to < 0 || to >= prev.stageTemplates.length) return prev
      const next = [...prev.stageTemplates]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return { ...prev, stageTemplates: next }
    })
  }

  const handleSave = () => {
    const payload = {
      name: formState.name.trim(),
      description: formState.description.trim() || null,
      urlFields: formState.urlFields,
      stageTemplates: formState.stageTemplates
        .filter((s) => s.name.trim().length > 0)
        .map((s, index) => ({ ...s, sortOrder: index })),
    }

    if (!payload.name) return

    if (editingId) {
      updateType.mutate(
        { id: editingId, ...payload },
        { onSuccess: closeForm },
      )
    } else {
      createType.mutate(payload, { onSuccess: closeForm })
    }
  }

  const handleDelete = () => {
    if (!typeToDelete) return
    deleteType.mutate(typeToDelete.id, {
      onSettled: () => setTypeToDelete(null),
    })
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Tipos de Producto</DialogTitle>
          <DialogDescription>
            Administrá los tipos de producto, los campos de URL que aplican y su
            plantilla del checklist.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-1">
          {isFormOpen ? (
            <div className="space-y-4 p-1">
              <div className="space-y-2">
                <Label htmlFor="type-name">
                  Nombre <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="type-name"
                  value={formState.name}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Ej: Sitio web interno"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="type-description">Descripción</Label>
                <Textarea
                  id="type-description"
                  className="resize-none"
                  value={formState.description}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Para qué sirve este tipo de producto."
                />
              </div>

              <div className="space-y-2">
                <Label>Campos de URL del formulario</Label>
                <p className="text-xs text-muted-foreground">
                  La URL de demo (Vercel) y las URLs personalizadas se muestran
                  siempre, sin importar el tipo.
                </p>
                {PRODUCT_URL_FIELDS.map((field) => (
                  <div key={field.value} className="flex items-center gap-2">
                    <Checkbox
                      id={`url-${field.value}`}
                      checked={formState.urlFields.includes(field.value)}
                      onCheckedChange={(checked) =>
                        toggleUrlField(field.value, checked === true)
                      }
                    />
                    <Label
                      htmlFor={`url-${field.value}`}
                      className="cursor-pointer font-normal"
                    >
                      {field.label}
                    </Label>
                  </div>
                ))}
              </div>

              <Separator className="bg-black" style={{ height: '2px' }} />

              <div className="space-y-2">
                <Label>Plantilla del checklist</Label>
                {formState.stageTemplates.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Sin ítems: los productos de este tipo arrancan con el
                    checklist vacío.
                  </p>
                )}
                {formState.stageTemplates.map((stage, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <span className="w-6 text-sm text-muted-foreground">
                      {index + 1}.
                    </span>
                    <Input
                      value={stage.name}
                      onChange={(e) => updateStageName(index, e.target.value)}
                      placeholder="Nombre del ítem"
                      aria-label={`Nombre del ítem ${index + 1}`}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      disabled={index === 0}
                      onClick={() => moveStage(index, index - 1)}
                      aria-label={`Subir el ítem ${index + 1}`}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      disabled={index === formState.stageTemplates.length - 1}
                      onClick={() => moveStage(index, index + 1)}
                      aria-label={`Bajar el ítem ${index + 1}`}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => removeStage(index)}
                      aria-label={`Eliminar el ítem ${index + 1}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addStage}
                >
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Añadir ítem
                </Button>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="default"
                  onClick={closeForm}
                  disabled={isSaving}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !formState.name.trim()}
                >
                  {isSaving ? 'Guardando...' : 'Guardar'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 p-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openCreateForm}
              >
                <PlusCircle className="mr-2 h-4 w-4" />
                Nuevo tipo
              </Button>

              {isLoading && (
                <p className="text-sm text-muted-foreground">
                  Cargando tipos...
                </p>
              )}

              {!isLoading && productTypes.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Todavía no hay tipos de producto.
                </p>
              )}

              {productTypes.map((type) => (
                <div
                  key={type.id}
                  className="flex items-start justify-between gap-3 border-2 border-black p-3 bg-neo-gray-light"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold">{type.name}</p>
                      {type.isSystem && (
                        <Badge variant="default">
                          <Lock className="mr-1 h-3 w-3" />
                          Sistema
                        </Badge>
                      )}
                    </div>
                    {type.description && (
                      <p className="text-sm text-muted-foreground">
                        {type.description}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {type.stageTemplates.length} ítems del checklist ·{' '}
                      {type.urlFields.length} campos de URL
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => openEditForm(type)}
                      aria-label={`Editar el tipo ${type.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    {type.isSystem ? (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span tabIndex={0}>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                disabled
                                aria-label={`El tipo ${type.name} es de sistema y no se puede eliminar`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            Los tipos de sistema no se pueden eliminar.
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setTypeToDelete(type)}
                        aria-label={`Eliminar el tipo ${type.name}`}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>

      <AlertDialog
        open={!!typeToDelete}
        onOpenChange={(open) => {
          if (!open) setTypeToDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el tipo?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará &quot;{typeToDelete?.name}&quot; y su plantilla del
              checklist. Los productos que lo usaban quedan sin tipo (su checklist
              no se toca).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteType.isPending}
            >
              {deleteType.isPending ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}
