'use client'

import { useState } from 'react'
import { Rocket } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { usePermissionChecks } from '@/lib/rbac/hooks'
import { notifyMailEvent } from '@/lib/mailing'
import type { Product } from '@/lib/types'

/**
 * "Solicitar pase a PROD" (Fase 3).
 *
 * Pedido formal a IT: nunca se dispara solo, siempre con este botón y una
 * confirmación. A diferencia del resto del mailing (fire-and-forget), acá sí se
 * le muestra el resultado al usuario, porque es una acción explícita: necesita
 * saber si el pedido salió y a cuánta gente le llegó.
 *
 * Visible para ADMIN y USER (mismo permiso que editar productos).
 */
export function RequestProductionButton({ product }: { product: Product }) {
  const { canEditProducts } = usePermissionChecks()
  const { toast } = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [isSending, setIsSending] = useState(false)

  if (!canEditProducts) return null

  const handleConfirm = async () => {
    setIsSending(true)

    const result = await notifyMailEvent({
      event: 'READY_FOR_PRODUCTION',
      productId: product.id,
      comment: comment.trim() || undefined,
    })

    setIsSending(false)
    setIsOpen(false)
    setComment('')

    if (!result) {
      toast({
        title: '✕ No se pudo enviar el pedido',
        description:
          'Revisá la conexión e intentá de nuevo. El producto no se modificó.',
        variant: 'destructive',
      })
      return
    }

    if (result.sent === 0) {
      toast({
        title: 'Sin destinatarios configurados',
        description:
          'No hay nadie cargado para el evento "pedido de pase a producción". Un administrador puede configurarlo en Grupos de mailing.',
      })
      return
    }

    toast({
      title: '✓ Pedido enviado',
      description: `Se avisó a ${result.sent} destinatario${
        result.sent === 1 ? '' : 's'
      }.`,
      variant: 'success',
    })
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setIsOpen(true)}
      >
        <Rocket className="mr-2 h-4 w-4" aria-hidden="true" />
        Solicitar pase a PROD
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Solicitar pase a producción</DialogTitle>
            <DialogDescription>
              Se le va a enviar un pedido por mail al equipo configurado para
              este evento, con los datos y las URLs de &quot;{product.name}
              &quot;.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="prod-request-comment">Comentario (opcional)</Label>
            <Textarea
              id="prod-request-comment"
              className="resize-none"
              value={comment}
              maxLength={1000}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ej: pasar el jueves después de las 18 h."
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="default"
              onClick={() => setIsOpen(false)}
              disabled={isSending}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={handleConfirm} disabled={isSending}>
              {isSending ? 'Enviando...' : 'Enviar pedido'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
