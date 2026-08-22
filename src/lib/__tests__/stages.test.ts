import { describe, it, expect, vi, beforeAll } from 'vitest'
import {
  buildStageRows,
  getStageProgress,
  normalizeStageOrder,
  productStagesToFormData,
  stagesMatchTemplate,
  templateToStageForm,
} from '../stages'
import type { ProductStage, StageTemplate } from '../types'

const template = (name: string, sortOrder: number): StageTemplate => ({
  id: `tpl-${sortOrder}`,
  name,
  sortOrder,
  productTypeId: 'type-1',
})

const stage = (over: Partial<ProductStage> = {}): ProductStage => ({
  id: 'stage-1',
  name: 'Etapa',
  sortOrder: 0,
  completed: false,
  completedAt: null,
  completedById: null,
  responsibleId: null,
  responsibleName: null,
  productId: 'prod-1',
  ...over,
})

beforeAll(() => {
  // crypto.randomUUID no existe en todos los entornos de test de Node.
  if (!globalThis.crypto?.randomUUID) {
    vi.stubGlobal('crypto', {
      ...globalThis.crypto,
      randomUUID: () => 'generated-uuid',
    })
  }
})

describe('getStageProgress', () => {
  it('devuelve 0/0 sin etapas', () => {
    expect(getStageProgress([])).toEqual({
      completed: 0,
      total: 0,
      percent: 0,
      allCompleted: false,
    })
  })

  it('tolera null/undefined', () => {
    expect(getStageProgress(null).total).toBe(0)
    expect(getStageProgress(undefined).allCompleted).toBe(false)
  })

  it('cuenta completadas y calcula el porcentaje redondeado', () => {
    const progress = getStageProgress([
      { completed: true },
      { completed: true },
      { completed: false },
    ])

    expect(progress.completed).toBe(2)
    expect(progress.total).toBe(3)
    expect(progress.percent).toBe(67)
    expect(progress.allCompleted).toBe(false)
  })

  it('marca allCompleted solo si todas están completadas', () => {
    expect(getStageProgress([{ completed: true }]).allCompleted).toBe(true)
    expect(
      getStageProgress([{ completed: true }, { completed: false }])
        .allCompleted,
    ).toBe(false)
  })
})

describe('templateToStageForm', () => {
  it('ordena por sortOrder y reindexa desde 0', () => {
    const result = templateToStageForm([
      template('Segunda', 5),
      template('Primera', 1),
    ])

    expect(result.map((s) => s.name)).toEqual(['Primera', 'Segunda'])
    expect(result.map((s) => s.sortOrder)).toEqual([0, 1])
  })

  it('las etapas de plantilla nacen sin completar ni responsable', () => {
    const [first] = templateToStageForm([template('Diseñar', 1)])

    expect(first.completed).toBe(false)
    expect(first.completedAt).toBeNull()
    expect(first.responsibleId).toBeNull()
    expect(first.responsibleName).toBeNull()
    expect(first.id).toBeUndefined()
  })

  it('tolera una plantilla vacía', () => {
    expect(templateToStageForm(undefined)).toEqual([])
  })
})

describe('productStagesToFormData', () => {
  it('conserva id y avance, y reindexa el orden', () => {
    const completedAt = new Date('2026-08-01T10:00:00Z')
    const result = productStagesToFormData([
      stage({ id: 'b', name: 'B', sortOrder: 9, completed: true, completedAt }),
      stage({ id: 'a', name: 'A', sortOrder: 3 }),
    ])

    expect(result.map((s) => s.id)).toEqual(['a', 'b'])
    expect(result.map((s) => s.sortOrder)).toEqual([0, 1])
    expect(result[1].completed).toBe(true)
    expect(result[1].completedAt).toBe(completedAt)
  })
})

describe('normalizeStageOrder', () => {
  it('reasigna sortOrder según la posición', () => {
    const result = normalizeStageOrder([
      { name: 'a', sortOrder: 7 },
      { name: 'b', sortOrder: 7 },
      { name: 'c', sortOrder: 0 },
    ])

    expect(result.map((s) => s.sortOrder)).toEqual([0, 1, 2])
    expect(result.map((s) => s.name)).toEqual(['a', 'b', 'c'])
  })
})

describe('stagesMatchTemplate', () => {
  const templates = [template('Uno', 1), template('Dos', 2)]

  it('reconoce un checklist recién precargado', () => {
    expect(stagesMatchTemplate(templateToStageForm(templates), templates)).toBe(
      true,
    )
  })

  it('detecta un nombre editado', () => {
    const stages = templateToStageForm(templates)
    stages[0].name = 'Uno editado'
    expect(stagesMatchTemplate(stages, templates)).toBe(false)
  })

  it('detecta etapas agregadas o quitadas', () => {
    const stages = templateToStageForm(templates).slice(0, 1)
    expect(stagesMatchTemplate(stages, templates)).toBe(false)
  })

  it('detecta un responsable asignado', () => {
    const stages = templateToStageForm(templates)
    stages[1].responsibleName = 'Marco'
    expect(stagesMatchTemplate(stages, templates)).toBe(false)
  })

  it('un checklist vacío coincide con una plantilla vacía', () => {
    expect(stagesMatchTemplate([], [])).toBe(true)
  })
})

describe('buildStageRows', () => {
  const input = [
    {
      id: 'existing-1',
      name: '  Diseñar  ',
      sortOrder: 4,
      responsibleId: 'user-1',
      responsibleName: 'Marco',
      completed: true,
      completedAt: new Date('2026-08-01T10:00:00Z'),
      completedById: 'user-2',
    },
    { name: 'Nueva', sortOrder: 1, responsibleName: '  ' },
  ]

  it('NO manda las claves de completado por defecto (la RPC preserva el avance)', () => {
    const [first] = buildStageRows(input, 'prod-1', { preserveIds: true })

    expect('completed' in first).toBe(false)
    expect('completed_at' in first).toBe(false)
    expect('completed_by_id' in first).toBe(false)
  })

  it('preserva los ids existentes cuando se pide', () => {
    const rows = buildStageRows(input, 'prod-1', { preserveIds: true })

    expect(rows[0].id).toBe('existing-1')
    expect(rows[1].id).not.toBe('existing-1')
  })

  it('genera ids nuevos si no se preservan (alta de producto)', () => {
    const rows = buildStageRows(input, 'prod-1')
    expect(rows[0].id).not.toBe('existing-1')
  })

  it('normaliza orden, nombres, responsables y product_id', () => {
    const rows = buildStageRows(input, 'prod-1', { preserveIds: true })

    expect(rows.map((r) => r.sort_order)).toEqual([0, 1])
    expect(rows[0].name).toBe('Diseñar')
    expect(rows[0].responsible_id).toBe('user-1')
    expect(rows[0].responsible_name).toBe('Marco')
    expect(rows[1].responsible_id).toBeNull()
    expect(rows[1].responsible_name).toBeNull()
    expect(rows.every((r) => r.product_id === 'prod-1')).toBe(true)
  })

  it('manda el completado explícito con includeCompletion', () => {
    const [first, second] = buildStageRows(input, 'prod-1', {
      preserveIds: true,
      includeCompletion: true,
    })

    expect(first.completed).toBe(true)
    expect(first.completed_at).toBe('2026-08-01T10:00:00.000Z')
    expect(first.completed_by_id).toBe('user-2')
    expect(second.completed).toBe(false)
    expect(second.completed_at).toBeNull()
    expect(second.completed_by_id).toBeNull()
  })

  it('devuelve un array vacío sin etapas', () => {
    expect(buildStageRows(undefined, 'prod-1')).toEqual([])
    expect(buildStageRows([], 'prod-1')).toEqual([])
  })
})
