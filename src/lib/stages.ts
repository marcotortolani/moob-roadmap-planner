/**
 * Lógica pura del checklist de etapas (Fase 2).
 *
 * Acá vive todo lo que no depende de React ni de Supabase: cálculo de progreso,
 * conversión plantilla → checklist, normalización de orden y armado del payload
 * que consume la RPC `replace_product_children`.
 */

import type {
  ProductStage,
  ProductStageFormData,
  StageTemplate,
} from './types'

export interface StageProgress {
  /** Etapas completadas. */
  completed: number
  /** Total de etapas del checklist. */
  total: number
  /** Porcentaje 0-100 (0 si no hay etapas). */
  percent: number
  /** true solo si hay etapas y TODAS están completadas. */
  allCompleted: boolean
}

/** Progreso del checklist: "X de N etapas". */
export function getStageProgress(
  stages: ReadonlyArray<{ completed?: boolean }> | null | undefined,
): StageProgress {
  const total = stages?.length ?? 0
  const completed = (stages ?? []).filter((s) => s.completed === true).length
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100)

  return {
    completed,
    total,
    percent,
    allCompleted: total > 0 && completed === total,
  }
}

/** Plantilla de un tipo de producto → checklist editable del formulario. */
export function templateToStageForm(
  templates: ReadonlyArray<StageTemplate> | null | undefined,
): ProductStageFormData[] {
  return [...(templates ?? [])]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((t, index) => ({
      name: t.name,
      sortOrder: index,
      completed: false,
      completedAt: null,
      completedById: null,
      responsibleId: null,
      responsibleName: null,
    }))
}

/** Etapas persistidas de un producto → valores por defecto del formulario. */
export function productStagesToFormData(
  stages: ReadonlyArray<ProductStage> | null | undefined,
): ProductStageFormData[] {
  return [...(stages ?? [])]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((s, index) => ({
      id: s.id,
      name: s.name,
      sortOrder: index,
      completed: s.completed,
      completedAt: s.completedAt,
      completedById: s.completedById,
      responsibleId: s.responsibleId,
      responsibleName: s.responsibleName,
    }))
}

/** Reasigna `sortOrder` según la posición actual en el array. */
export function normalizeStageOrder<T extends { sortOrder: number }>(
  stages: ReadonlyArray<T>,
): T[] {
  return stages.map((stage, index) => ({ ...stage, sortOrder: index }))
}

/**
 * ¿El checklist actual sigue siendo exactamente la plantilla del tipo?
 * Se usa para decidir si hace falta pedir confirmación antes de reemplazarlo
 * al cambiar de tipo de producto: si el usuario ya lo tocó, se pregunta.
 */
export function stagesMatchTemplate(
  stages: ReadonlyArray<ProductStageFormData> | null | undefined,
  templates: ReadonlyArray<StageTemplate> | null | undefined,
): boolean {
  const current = stages ?? []
  const expected = templateToStageForm(templates)

  if (current.length !== expected.length) return false

  return current.every((stage, index) => {
    const target = expected[index]
    return (
      stage.name.trim() === target.name.trim() &&
      !stage.responsibleId &&
      !stage.responsibleName
    )
  })
}

/** Fila de `product_stages` tal como la espera la RPC (snake_case). */
export interface StageRow {
  id: string
  name: string
  sort_order: number
  responsible_id: string | null
  responsible_name: string | null
  product_id: string
  /** Solo presente si se pide enviar el estado de completado explícitamente. */
  completed?: boolean
  completed_at?: string | null
  completed_by_id?: string | null
}

export interface StageInput {
  id?: string
  name: string
  sortOrder: number
  responsibleId?: string | null
  responsibleName?: string | null
  completed?: boolean
  completedAt?: Date | null
  completedById?: string | null
}

/**
 * Arma el payload de etapas para `replace_product_children`.
 *
 * Por defecto NO envía las claves de completado: la RPC preserva el estado
 * (`completed`/`completed_at`/`completed_by_id`) de las etapas que ya existían,
 * matcheando por id. El formulario nunca edita el completado, así que enviar
 * esas claves solo abriría la puerta a pisar avances con datos viejos del form.
 *
 * `includeCompletion: true` fuerza el envío explícito (la RPC respeta lo que
 * venga), útil si en el futuro alguna pantalla necesita setearlo en batch.
 */
export function buildStageRows(
  stages: ReadonlyArray<StageInput> | null | undefined,
  productId: string,
  options: { preserveIds?: boolean; includeCompletion?: boolean } = {},
): StageRow[] {
  const { preserveIds = false, includeCompletion = false } = options

  return normalizeStageOrder(
    (stages ?? []).map((s) => ({ ...s, sortOrder: s.sortOrder ?? 0 })),
  ).map((stage) => {
    const row: StageRow = {
      id: preserveIds && stage.id ? stage.id : crypto.randomUUID(),
      name: stage.name.trim(),
      sort_order: stage.sortOrder,
      responsible_id: stage.responsibleId || null,
      responsible_name: stage.responsibleName?.trim() || null,
      product_id: productId,
    }

    if (includeCompletion) {
      row.completed = stage.completed ?? false
      row.completed_at = stage.completedAt
        ? stage.completedAt.toISOString()
        : null
      row.completed_by_id = stage.completedById ?? null
    }

    return row
  })
}
