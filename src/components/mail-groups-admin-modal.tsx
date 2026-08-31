'use client'

import { useState } from 'react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { Lock, Pencil, PlusCircle, Trash2, UserPlus } from 'lucide-react'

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import {
  MAIL_EVENTS,
  MAIL_EVENT_LABELS,
  MailGroupMemberSchema,
  MailGroupSchema,
  type MailEvent,
} from '@/lib/mailing'
import {
  useAppUsers,
  useProductTypes,
  useMailGroups,
  useMailRules,
  useMailLog,
  useCreateMailGroup,
  useUpdateMailGroup,
  useDeleteMailGroup,
  useAddMailGroupMember,
  useRemoveMailGroupMember,
  useCreateMailRule,
  useSetMailRuleEnabled,
  useDeleteMailRule,
  type MailGroupWithMembers,
} from '@/hooks/queries'

/** Valor centinela del select "cualquier tipo de producto" (Radix no acepta ''). */
const ANY_TYPE = '__ANY__'

/**
 * Administración del mailing por grupos y eventos (solo ADMIN).
 *
 * Tres secciones:
 *   - Grupos: CRUD + miembros (usuarios de la app o mails externos).
 *   - Reglas: evento → grupo, con switch de activación y tipo opcional.
 *   - Historial: últimos 50 envíos registrados en `mail_log`.
 *
 * Los grupos de sistema (Producto / Comercial / IT) se editan pero no se
 * borran: la RLS lo impide y acá el botón queda deshabilitado con un tooltip.
 */
export function MailGroupsAdminModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean
  onClose: () => void
}) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Grupos de mailing</DialogTitle>
          <DialogDescription>
            Quién recibe qué aviso. Los mails salen automáticamente al completar
            checklist y a pedido para el pase a producción.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="grupos" className="flex-1 flex flex-col min-h-0">
          <TabsList>
            <TabsTrigger value="grupos">Grupos</TabsTrigger>
            <TabsTrigger value="reglas">Reglas</TabsTrigger>
            <TabsTrigger value="historial">Historial</TabsTrigger>
          </TabsList>

          <TabsContent
            value="grupos"
            className="flex-1 overflow-y-auto pr-1 mt-3"
          >
            {isOpen && <GroupsTab />}
          </TabsContent>
          <TabsContent
            value="reglas"
            className="flex-1 overflow-y-auto pr-1 mt-3"
          >
            {isOpen && <RulesTab />}
          </TabsContent>
          <TabsContent
            value="historial"
            className="flex-1 overflow-y-auto pr-1 mt-3"
          >
            {isOpen && <LogTab />}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

// ────────────────────────────────────────────────────────────
// Grupos
// ────────────────────────────────────────────────────────────

function GroupsTab() {
  const { data: groups = [], isLoading } = useMailGroups()
  const createGroup = useCreateMailGroup()
  const updateGroup = useUpdateMailGroup()
  const deleteGroup = useDeleteMailGroup()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [groupToDelete, setGroupToDelete] =
    useState<MailGroupWithMembers | null>(null)

  const isSaving = createGroup.isPending || updateGroup.isPending

  const openCreate = () => {
    setEditingId(null)
    setName('')
    setDescription('')
    setFormError(null)
    setIsFormOpen(true)
  }

  const openEdit = (group: MailGroupWithMembers) => {
    setEditingId(group.id)
    setName(group.name)
    setDescription(group.description ?? '')
    setFormError(null)
    setIsFormOpen(true)
  }

  const closeForm = () => {
    setIsFormOpen(false)
    setEditingId(null)
    setFormError(null)
  }

  const handleSave = () => {
    const parsed = MailGroupSchema.safeParse({ name, description })
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Datos inválidos.')
      return
    }

    const payload = {
      name: parsed.data.name,
      description: parsed.data.description?.trim() || null,
    }

    if (editingId) {
      updateGroup.mutate({ id: editingId, ...payload }, { onSuccess: closeForm })
    } else {
      createGroup.mutate(payload, { onSuccess: closeForm })
    }
  }

  if (isFormOpen) {
    return (
      <div className="space-y-4 p-1">
        <div className="space-y-2">
          <Label htmlFor="group-name">
            Nombre <span className="text-destructive">*</span>
          </Label>
          <Input
            id="group-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Soporte"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="group-description">Descripción</Label>
          <Textarea
            id="group-description"
            className="resize-none"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Para qué avisos se usa este grupo."
          />
        </div>

        {formError && <p className="text-sm text-destructive">{formError}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="default"
            onClick={closeForm}
            disabled={isSaving}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave} disabled={isSaving}>
            {isSaving ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3 p-1">
      <Button type="button" variant="outline" size="sm" onClick={openCreate}>
        <PlusCircle className="mr-2 h-4 w-4" />
        Nuevo grupo
      </Button>

      {isLoading && (
        <p className="text-sm text-muted-foreground">Cargando grupos...</p>
      )}

      {!isLoading && groups.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Todavía no hay grupos de mailing.
        </p>
      )}

      {groups.map((group) => (
        <GroupCard
          key={group.id}
          group={group}
          onEdit={() => openEdit(group)}
          onDelete={() => setGroupToDelete(group)}
        />
      ))}

      <AlertDialog
        open={!!groupToDelete}
        onOpenChange={(open) => {
          if (!open) setGroupToDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar el grupo?</AlertDialogTitle>
            <AlertDialogDescription>
              Se elimina &quot;{groupToDelete?.name}&quot; con sus miembros y sus
              reglas. Los avisos que dependían de este grupo dejan de enviarse.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (groupToDelete) {
                  deleteGroup.mutate(groupToDelete.id, {
                    onSettled: () => setGroupToDelete(null),
                  })
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteGroup.isPending}
            >
              {deleteGroup.isPending ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function GroupCard({
  group,
  onEdit,
  onDelete,
}: {
  group: MailGroupWithMembers
  onEdit: () => void
  onDelete: () => void
}) {
  const { data: users = [] } = useAppUsers()
  const addMember = useAddMailGroupMember()
  const removeMember = useRemoveMailGroupMember()

  const [userId, setUserId] = useState('')
  const [email, setEmail] = useState('')
  const [externalName, setExternalName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const userLabel = (id: string) =>
    users.find((u) => u.id === id)?.name ?? 'Usuario de la app'

  const handleAddUser = () => {
    const parsed = MailGroupMemberSchema.safeParse({ kind: 'user', userId })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Elegí un usuario.')
      return
    }
    setError(null)
    addMember.mutate(
      { groupId: group.id, userId },
      { onSuccess: () => setUserId('') },
    )
  }

  const handleAddExternal = () => {
    const parsed = MailGroupMemberSchema.safeParse({
      kind: 'external',
      email,
      name: externalName,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Datos inválidos.')
      return
    }
    setError(null)
    addMember.mutate(
      { groupId: group.id, email, name: externalName },
      {
        onSuccess: () => {
          setEmail('')
          setExternalName('')
        },
      },
    )
  }

  return (
    <div className="border-2 border-black p-3 bg-neo-gray-light space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold">{group.name}</p>
            {group.isSystem && (
              <Badge variant="default">
                <Lock className="mr-1 h-3 w-3" />
                Sistema
              </Badge>
            )}
          </div>
          {group.description && (
            <p className="text-sm text-muted-foreground">{group.description}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {group.members.length}{' '}
            {group.members.length === 1 ? 'miembro' : 'miembros'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onEdit}
            aria-label={`Editar el grupo ${group.name}`}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          {group.isSystem ? (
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
                      aria-label={`El grupo ${group.name} es de sistema y no se puede eliminar`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  Los grupos de sistema no se pueden eliminar.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onDelete}
              aria-label={`Eliminar el grupo ${group.name}`}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          )}
        </div>
      </div>

      {group.members.length > 0 && (
        <ul className="space-y-1">
          {group.members.map((member) => (
            <li
              key={member.id}
              className="flex items-center justify-between gap-2 border-2 border-black bg-white px-2 py-1"
            >
              <span className="text-sm truncate">
                {member.userId ? (
                  <>
                    {userLabel(member.userId)}{' '}
                    <span className="text-muted-foreground">(app)</span>
                  </>
                ) : (
                  <>
                    {member.name ? `${member.name} — ` : ''}
                    {member.email}{' '}
                    <span className="text-muted-foreground">(externo)</span>
                  </>
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => removeMember.mutate(member.id)}
                aria-label="Quitar miembro del grupo"
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Separator className="bg-black" style={{ height: '2px' }} />

      <div className="grid gap-2 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`user-${group.id}`}>Agregar usuario de la app</Label>
          <div className="flex gap-2">
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger id={`user-${group.id}`}>
                <SelectValue placeholder="Elegí un usuario" />
              </SelectTrigger>
              <SelectContent>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleAddUser}
              disabled={addMember.isPending}
              aria-label="Agregar el usuario al grupo"
            >
              <UserPlus className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`email-${group.id}`}>Agregar externo</Label>
          <div className="flex gap-2">
            <Input
              id={`email-${group.id}`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mail@empresa.com"
            />
            <Input
              value={externalName}
              onChange={(e) => setExternalName(e.target.value)}
              placeholder="Nombre"
              aria-label="Nombre del destinatario externo"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleAddExternal}
              disabled={addMember.isPending}
              aria-label="Agregar el destinatario externo al grupo"
            >
              <PlusCircle className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

// ────────────────────────────────────────────────────────────
// Reglas
// ────────────────────────────────────────────────────────────

function RulesTab() {
  const { data: rules = [], isLoading } = useMailRules()
  const { data: groups = [] } = useMailGroups()
  const { data: productTypes = [] } = useProductTypes()
  const createRule = useCreateMailRule()
  const setEnabled = useSetMailRuleEnabled()
  const deleteRule = useDeleteMailRule()

  const [event, setEvent] = useState<MailEvent>('STAGE_COMPLETED')
  const [groupId, setGroupId] = useState('')
  const [productTypeId, setProductTypeId] = useState(ANY_TYPE)

  const groupName = (id: string) =>
    groups.find((g) => g.id === id)?.name ?? 'Grupo eliminado'
  const typeName = (id: string | null) =>
    id ? (productTypes.find((t) => t.id === id)?.name ?? id) : 'Todos los tipos'

  const handleCreate = () => {
    if (!groupId) return
    createRule.mutate({
      event,
      groupId,
      productTypeId: productTypeId === ANY_TYPE ? null : productTypeId,
    })
  }

  return (
    <div className="space-y-4 p-1">
      <div className="border-2 border-black p-3 bg-neo-gray-light space-y-3">
        <p className="font-semibold">Nueva regla</p>
        <div className="grid gap-2 md:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="rule-event">Evento</Label>
            <Select
              value={event}
              onValueChange={(v) => setEvent(v as MailEvent)}
            >
              <SelectTrigger id="rule-event">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MAIL_EVENTS.map((e) => (
                  <SelectItem key={e} value={e}>
                    {MAIL_EVENT_LABELS[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="rule-group">Grupo</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger id="rule-group">
                <SelectValue placeholder="Elegí un grupo" />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="rule-type">Tipo de producto</Label>
            <Select value={productTypeId} onValueChange={setProductTypeId}>
              <SelectTrigger id="rule-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY_TYPE}>Todos los tipos</SelectItem>
                {productTypes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleCreate}
          disabled={!groupId || createRule.isPending}
        >
          <PlusCircle className="mr-2 h-4 w-4" />
          Crear regla
        </Button>
      </div>

      {isLoading && (
        <p className="text-sm text-muted-foreground">Cargando reglas...</p>
      )}

      {!isLoading && rules.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No hay reglas configuradas: no se envía ningún aviso automático.
        </p>
      )}

      {rules.map((rule) => (
        <div
          key={rule.id}
          className="flex items-center justify-between gap-3 border-2 border-black p-3 bg-neo-gray-light"
        >
          <div className="min-w-0">
            <p className="font-semibold">{MAIL_EVENT_LABELS[rule.event]}</p>
            <p className="text-sm text-muted-foreground">
              → {groupName(rule.groupId)} · {typeName(rule.productTypeId)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={rule.enabled}
              onCheckedChange={(checked) =>
                setEnabled.mutate({ id: rule.id, enabled: checked })
              }
              aria-label={`Activar la regla ${MAIL_EVENT_LABELS[rule.event]} para ${groupName(rule.groupId)}`}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => deleteRule.mutate(rule.id)}
              aria-label="Eliminar la regla"
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}

// ────────────────────────────────────────────────────────────
// Historial
// ────────────────────────────────────────────────────────────

function LogTab() {
  const { data: entries = [], isLoading } = useMailLog()

  if (isLoading) {
    return (
      <p className="text-sm text-muted-foreground p-1">Cargando historial...</p>
    )
  }

  if (entries.length === 0) {
    return (
      <p className="text-sm text-muted-foreground p-1">
        Todavía no se registró ningún envío.
      </p>
    )
  }

  return (
    <div className="space-y-2 p-1">
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="border-2 border-black p-3 bg-neo-gray-light space-y-1"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">{MAIL_EVENT_LABELS[entry.event]}</p>
            <Badge variant={entry.status === 'SENT' ? 'live' : 'destructive'}>
              {entry.status === 'SENT' ? 'Enviado' : 'Error'}
            </Badge>
          </div>
          <p className="text-sm">
            {entry.productName ?? 'Producto eliminado'}
            {entry.stageName ? ` · ${entry.stageName}` : ''}
          </p>
          <p className="text-xs text-muted-foreground">
            {format(entry.createdAt, "d MMM yyyy 'a las' HH:mm", { locale: es })}{' '}
            · {entry.recipients.length}{' '}
            {entry.recipients.length === 1 ? 'destinatario' : 'destinatarios'}
          </p>
          {entry.recipients.length > 0 && (
            <p className="text-xs text-muted-foreground break-all">
              {entry.recipients.map((r) => r.email).join(', ')}
            </p>
          )}
          {entry.error && (
            <p className="text-xs text-destructive">{entry.error}</p>
          )}
        </div>
      ))}
    </div>
  )
}
