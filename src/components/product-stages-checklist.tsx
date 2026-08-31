'use client'

import { useState } from 'react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { User as UserIcon } from 'lucide-react'

import type { Product } from '@/lib/types'
import { Status } from '@/lib/types'
import { getStageProgress } from '@/lib/stages'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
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
import { usePermissionChecks } from '@/lib/rbac/hooks'
import { useToggleProductStage, useUpdateProduct, useAppUsers } from '@/hooks/queries'

/** Barra de progreso del checklist, reutilizable en el detalle y en la card. */
export function StageProgressBar({
  stages,
  compact = false,
}: {
  stages: Product['stages']
  compact?: boolean
}) {
  const progress = getStageProgress(stages)

  if (progress.total === 0) return null

  return (
    <div className={compact ? 'space-y-1' : 'space-y-2'}>
      <div
        className={`w-full border-2 border-black bg-white ${compact ? 'h-2' : 'h-3'}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.completed}
        aria-label={`${progress.completed} de ${progress.total} del checklist completadas`}
      >
        <div
          className="h-full bg-green-500 transition-all duration-300"
          style={{ width: `${progress.percent}%` }}
        />
      </div>
      <p
        className={`text-muted-foreground ${compact ? 'text-[11px]' : 'text-sm'}`}
      >
        {progress.completed} de {progress.total} del checklist completadas
      </p>
    </div>
  )
}

/**
 * Checklist de etapas del detalle del producto.
 *
 * ADMIN y USER pueden marcar/desmarcar (mismo permiso que editar productos);
 * GUEST sólo ve. Al completar la última etapa pendiente se ofrece —con
 * confirmación, nunca automáticamente— pasar el producto a DEMO_OK.
 */
export function ProductStagesChecklist({ product }: { product: Product }) {
  const { canEditProducts } = usePermissionChecks()
  const toggleStage = useToggleProductStage()
  const updateProduct = useUpdateProduct()
  const { data: users = [] } = useAppUsers()
  const [showDemoOkPrompt, setShowDemoOkPrompt] = useState(false)

  const stages = product.stages ?? []
  const progress = getStageProgress(stages)

  if (stages.length === 0) return null

  const userName = (userId: string | null) =>
    users.find((u) => u.id === userId)?.name ?? null

  const handleToggle = (stageId: string, stageName: string, completed: boolean) => {
    toggleStage.mutate(
      { stageId, productId: product.id, completed, stageName },
      {
        onSuccess: () => {
          const willBeComplete =
            completed &&
            stages.every((s) => s.id === stageId || s.completed)

          if (
            willBeComplete &&
            product.status !== Status.DEMO_OK &&
            product.status !== Status.LIVE
          ) {
            setShowDemoOkPrompt(true)
          }
        },
      },
    )
  }

  const handleConfirmDemoOk = () => {
    updateProduct.mutate({ id: product.id, status: Status.DEMO_OK })
    setShowDemoOkPrompt(false)
  }

  return (
    <>
      <div className="space-y-3">
        <StageProgressBar stages={stages} />

        <div className="space-y-2">
          {stages.map((stage) => {
            const responsible =
              userName(stage.responsibleId) || stage.responsibleName
            const completedBy = userName(stage.completedById)

            return (
              <div
                key={stage.id}
                className="flex items-start gap-3 border-2 border-black p-3 bg-neo-gray-light"
              >
                <Checkbox
                  id={`stage-${stage.id}`}
                  checked={stage.completed}
                  disabled={!canEditProducts || toggleStage.isPending}
                  onCheckedChange={(checked) =>
                    handleToggle(stage.id, stage.name, checked === true)
                  }
                  aria-label={`Marcar el ítem ${stage.name} como completado`}
                  className="mt-1"
                />
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor={`stage-${stage.id}`}
                    className={`font-semibold ${
                      canEditProducts ? 'cursor-pointer' : ''
                    } ${stage.completed ? 'line-through text-muted-foreground' : ''}`}
                  >
                    {stage.name}
                  </label>
                  {responsible && (
                    <p className="flex items-center gap-1 text-sm text-muted-foreground">
                      <UserIcon className="h-3 w-3" aria-hidden="true" />
                      {responsible}
                    </p>
                  )}
                  {stage.completed && stage.completedAt && (
                    <p className="text-xs text-muted-foreground">
                      Completada{completedBy ? ` por ${completedBy}` : ''} el{' '}
                      {format(stage.completedAt, "d MMM yyyy 'a las' HH:mm", {
                        locale: es,
                      })}
                    </p>
                  )}
                </div>
                {stage.completed && <Badge variant="live">Completada</Badge>}
              </div>
            )
          })}
        </div>
      </div>

      <AlertDialog
        open={showDemoOkPrompt}
        onOpenChange={setShowDemoOkPrompt}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¡Checklist completo! ({progress.total} de {progress.total})
            </AlertDialogTitle>
            <AlertDialogDescription>
              Todos los ítems del checklist de &quot;{product.name}&quot; están completados.
              ¿Querés actualizar el estado del producto a Demo?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Ahora no</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDemoOk}
              disabled={updateProduct.isPending}
            >
              Pasar a Demo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
