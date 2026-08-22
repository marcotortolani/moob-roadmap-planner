'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createUntypedClient } from '@/lib/supabase/untyped-client'
import { mapDbProductType, type DbProductType } from '@/lib/data-mappers'
import type { ProductType } from '@/lib/types'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/auth-context'
import { productKeys } from './use-products'

export const productTypeKeys = {
  all: ['productTypes'] as const,
  lists: () => [...productTypeKeys.all, 'list'] as const,
}

/** Etapa de plantilla tal como la edita la pantalla de administración. */
export interface StageTemplateInput {
  id?: string
  name: string
  sortOrder: number
}

export interface ProductTypeInput {
  name: string
  description?: string | null
  urlFields: string[]
  stageTemplates: StageTemplateInput[]
}

const SELECT_WITH_TEMPLATES = `
  id,
  name,
  description,
  is_system,
  url_fields,
  created_at,
  updated_at,
  stageTemplates:stage_templates(id, name, sort_order, product_type_id)
`

async function fetchProductTypes(): Promise<ProductType[]> {
  const supabase = createUntypedClient()
  const { data, error } = await supabase
    .from('product_types')
    .select(SELECT_WITH_TEMPLATES)
    .order('name', { ascending: true })

  if (error) {
    console.error('Error fetching product types:', error)
    throw new Error(error.message)
  }

  return (data || []).map((t) => mapDbProductType(t as unknown as DbProductType))
}

/**
 * Tipos de producto con su plantilla de etapas.
 * Cambian poquísimo (los administra un ADMIN), así que el staleTime es largo.
 */
export function useProductTypes() {
  const { loading: authLoading, user } = useAuth()

  return useQuery({
    queryKey: [...productTypeKeys.lists(), user?.id],
    queryFn: fetchProductTypes,
    staleTime: 30 * 60 * 1000, // 30 minutos
    gcTime: 60 * 60 * 1000,
    enabled: !authLoading && !!user,
  })
}

/**
 * Reemplaza las etapas de plantilla de un tipo (delete + insert).
 *
 * A diferencia del checklist de un producto, esto NO pasa por una RPC: es una
 * pantalla de ADMIN, de uso esporádico, y las plantillas no guardan avance que
 * se pueda perder (se copian al crear el producto). Si el insert fallara, el
 * error se propaga y el ADMIN vuelve a guardar.
 */
async function replaceStageTemplates(
  productTypeId: string,
  templates: StageTemplateInput[],
): Promise<void> {
  const supabase = createUntypedClient()

  const { error: deleteError } = await supabase
    .from('stage_templates')
    .delete()
    .eq('product_type_id', productTypeId)

  if (deleteError) {
    console.error('Error deleting stage templates:', deleteError)
    throw new Error(deleteError.message)
  }

  if (templates.length === 0) return

  const now = new Date().toISOString()
  const { error: insertError } = await supabase.from('stage_templates').insert(
    templates.map((t, index) => ({
      id: t.id || crypto.randomUUID(),
      name: t.name.trim(),
      sort_order: index,
      product_type_id: productTypeId,
      created_at: now,
      updated_at: now,
    })),
  )

  if (insertError) {
    console.error('Error inserting stage templates:', insertError)
    throw new Error(insertError.message)
  }
}

async function createProductType(input: ProductTypeInput): Promise<string> {
  const supabase = createUntypedClient()
  const id = crypto.randomUUID()
  const now = new Date().toISOString()

  const { error } = await supabase.from('product_types').insert({
    id,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    is_system: false,
    url_fields: input.urlFields,
    created_at: now,
    updated_at: now,
  })

  if (error) {
    console.error('Error creating product type:', error)
    throw new Error(error.message)
  }

  await replaceStageTemplates(id, input.stageTemplates)
  return id
}

async function updateProductType({
  id,
  ...input
}: ProductTypeInput & { id: string }): Promise<string> {
  const supabase = createUntypedClient()

  const { error } = await supabase
    .from('product_types')
    .update({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      url_fields: input.urlFields,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) {
    console.error('Error updating product type:', error)
    throw new Error(error.message)
  }

  await replaceStageTemplates(id, input.stageTemplates)
  return id
}

async function deleteProductType(id: string): Promise<void> {
  const supabase = createUntypedClient()
  const { error } = await supabase.from('product_types').delete().eq('id', id)

  if (error) {
    console.error('Error deleting product type:', error)
    throw new Error(error.message)
  }
}

export function useCreateProductType() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: createProductType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productTypeKeys.all })
      toast({
        title: '✓ Tipo creado',
        description: 'El tipo de producto se creó correctamente.',
        variant: 'success',
      })
    },
    onError: (error: Error) => {
      toast({
        title: '✕ Error al crear el tipo',
        description: error.message || 'No se pudo crear el tipo de producto.',
        variant: 'destructive',
      })
    },
  })
}

export function useUpdateProductType() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: updateProductType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productTypeKeys.all })
      // Los productos embeben su tipo en el select: hay que refrescarlos.
      queryClient.invalidateQueries({ queryKey: productKeys.all })
      toast({
        title: '✓ Tipo actualizado',
        description: 'Los cambios del tipo de producto se guardaron.',
        variant: 'success',
      })
    },
    onError: (error: Error) => {
      toast({
        title: '✕ Error al actualizar el tipo',
        description: error.message || 'No se pudo actualizar el tipo.',
        variant: 'destructive',
      })
    },
  })
}

export function useDeleteProductType() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: deleteProductType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productTypeKeys.all })
      queryClient.invalidateQueries({ queryKey: productKeys.all })
      toast({
        title: '✓ Tipo eliminado',
        description: 'El tipo de producto se eliminó.',
        variant: 'success',
      })
    },
    onError: (error: Error) => {
      toast({
        title: '✕ Error al eliminar el tipo',
        description:
          error.message ||
          'No se pudo eliminar el tipo (los tipos de sistema no se borran).',
        variant: 'destructive',
      })
    },
  })
}
