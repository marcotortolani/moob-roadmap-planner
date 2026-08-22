'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createUntypedClient } from '@/lib/supabase/untyped-client'
import type { Product } from '@/lib/types'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/auth-context'
import { getStageProgress } from '@/lib/stages'
import { notifyMailEvent } from '@/lib/mailing'
import { productKeys } from './use-products'

export interface ToggleStageInput {
  stageId: string
  productId: string
  completed: boolean
  /** Nombre de la etapa: sólo para el toast (y, en Fase 3, para el mail). */
  stageName?: string
}

export interface ToggleStageResult extends ToggleStageInput {
  completedAt: Date | null
  completedById: string | null
}

/**
 * ✅ PUNTO ÚNICO DE "ETAPA COMPLETADA".
 *
 * Mutación liviana e independiente del guardado del producto: actualiza una
 * sola fila de `product_stages`. No pasa por `replace_product_children` porque
 * no reemplaza nada, sólo marca avance.
 *
 * FASE 3 (mailing): este hook es el único lugar desde donde se marca/desmarca
 * una etapa. El disparo de `STAGE_COMPLETED` y `ALL_STAGES_COMPLETED` va en el
 * `onSuccess` de acá: el resultado trae `stageId`, `productId` y `completed`.
 * El estado "todas las etapas completadas" se calcula con
 * `getStageProgress(product.stages).allCompleted` (src/lib/stages.ts), que es
 * lo que ya usa el detalle del producto para ofrecer el pase a DEMO_OK.
 */
async function toggleProductStage(
  input: ToggleStageInput & { userId: string | null },
): Promise<ToggleStageResult> {
  const supabase = createUntypedClient()
  const completedAt = input.completed ? new Date() : null
  const completedById = input.completed ? input.userId : null

  const { error } = await supabase
    .from('product_stages')
    .update({
      completed: input.completed,
      completed_at: completedAt ? completedAt.toISOString() : null,
      completed_by_id: completedById,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.stageId)

  if (error) {
    console.error('Error updating product stage:', error)
    throw new Error(error.message)
  }

  return {
    stageId: input.stageId,
    productId: input.productId,
    completed: input.completed,
    stageName: input.stageName,
    completedAt,
    completedById,
  }
}

/** Aplica el cambio de una etapa sobre un producto del cache. */
function applyStageToggle(
  product: Product,
  input: ToggleStageInput,
  completedAt: Date | null,
  completedById: string | null,
): Product {
  return {
    ...product,
    stages: product.stages.map((stage) =>
      stage.id === input.stageId
        ? {
            ...stage,
            completed: input.completed,
            completedAt,
            completedById,
          }
        : stage,
    ),
  }
}

/** Etapas del producto tal como están en el cache antes de la mutación. */
function stagesFromCache(
  previousLists: Array<[unknown, Product[] | undefined]>,
  previousProduct: Product | undefined,
  productId: string,
): Product['stages'] {
  if (previousProduct) return previousProduct.stages ?? []

  for (const [, list] of previousLists) {
    const found = list?.find((p) => p.id === productId)
    if (found) return found.stages ?? []
  }

  return []
}

export function useToggleProductStage() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user } = useAuth()

  return useMutation({
    mutationFn: (input: ToggleStageInput) =>
      toggleProductStage({ ...input, userId: user?.id ?? null }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: productKeys.all })

      const previousLists = queryClient.getQueriesData<Product[]>({
        queryKey: productKeys.lists(),
      })
      const previousProduct = queryClient.getQueryData<Product>(
        productKeys.detail(input.productId),
      )
      const stagesBefore = stagesFromCache(
        previousLists,
        previousProduct,
        input.productId,
      )

      const completedAt = input.completed ? new Date() : null
      const completedById = input.completed ? user?.id ?? null : null

      queryClient.setQueriesData<Product[]>(
        { queryKey: productKeys.lists() },
        (old) =>
          old?.map((p) =>
            p.id === input.productId
              ? applyStageToggle(p, input, completedAt, completedById)
              : p,
          ),
      )

      if (previousProduct) {
        queryClient.setQueryData(
          productKeys.detail(input.productId),
          applyStageToggle(previousProduct, input, completedAt, completedById),
        )
      }

      return { previousLists, previousProduct, stagesBefore }
    },
    onSuccess: (result, _input, context) => {
      // Sin refetchQueries: invalidate ya dispara el refetch de las activas.
      queryClient.invalidateQueries({ queryKey: productKeys.all })

      // ── FASE 3: mailing por evento (fire-and-forget) ──────────────────
      // Solo al COMPLETAR una etapa; desmarcar no notifica a nadie.
      if (!result.completed) return

      const stagesBefore = context?.stagesBefore ?? []
      const wasAllCompleted = getStageProgress(stagesBefore).allCompleted
      const stagesAfter = stagesBefore.map((stage) =>
        stage.id === result.stageId ? { ...stage, completed: true } : stage,
      )
      const isAllCompleted = getStageProgress(stagesAfter).allCompleted

      void notifyMailEvent({
        event: 'STAGE_COMPLETED',
        productId: result.productId,
        stageId: result.stageId,
      })

      // "Esta era la última pendiente": se manda una sola vez, en la
      // transición. Si ya estaba todo completo, no se repite.
      if (isAllCompleted && !wasAllCompleted) {
        void notifyMailEvent({
          event: 'ALL_STAGES_COMPLETED',
          productId: result.productId,
        })
      }
    },
    onError: (error: Error, input, context) => {
      if (context?.previousLists) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data)
        }
      }
      if (context?.previousProduct) {
        queryClient.setQueryData(
          productKeys.detail(input.productId),
          context.previousProduct,
        )
      }

      console.error('Error toggling product stage:', error)
      toast({
        title: '✕ Error al actualizar la etapa',
        description:
          error.message || 'No se pudo guardar el cambio. Intenta nuevamente.',
        variant: 'destructive',
      })
    },
  })
}
