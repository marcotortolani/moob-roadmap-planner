import { describe, it, expect } from 'vitest'
import {
  mapDbProduct,
  mapDbMilestone,
  mapDbUserRef,
  mapDbProductStage,
  mapDbStageTemplate,
  mapDbProductType,
  type DbProduct,
  type DbProductStage,
  type DbProductType,
} from '../data-mappers'

const dbMilestone = {
  id: 'm1',
  name: 'Beta launch',
  start_date: '2026-03-15T12:00:00.000Z', // noon UTC — avoids midnight timezone boundary shifts
  end_date: '2026-03-31T12:00:00.000Z',
  status: 'PENDING',
  responsible_id: null,
  responsible_name: null,
  product_id: 'p1',
}

const dbUser = {
  id: 'u1',
  email: 'test@example.com',
  first_name: 'Ana',
  last_name: 'García',
  avatar_url: 'https://example.com/avatar.png',
}

const dbProduct: DbProduct = {
  id: 'p1',
  name: 'Mi Producto',
  operator: 'Movistar',
  country: 'ES',
  language: 'es-ES',
  client: null,
  status: 'PLANNED',
  start_date: '2026-01-01T00:00:00.000Z',
  end_date: '2026-12-31T00:00:00.000Z',
  card_color: '#FF6B6B',
  productive_url: 'https://example.com',
  vercel_demo_url: null,
  wp_content_prod_url: null,
  chatbot_url: null,
  comments: 'Test comment',
  created_at: '2026-01-01T10:00:00.000Z',
  updated_at: '2026-01-15T10:00:00.000Z',
  created_by_id: 'u1',
  updated_by_id: null,
  milestones: [dbMilestone],
  customUrls: [],
  createdBy: dbUser,
  updatedBy: null,
}

describe('mapDbMilestone', () => {
  it('converts snake_case fields to camelCase', () => {
    const result = mapDbMilestone(dbMilestone)
    expect(result.id).toBe('m1')
    expect(result.name).toBe('Beta launch')
    expect(result.status).toBe('PENDING')
    expect(result.productId).toBe('p1')
  })

  it('produces Date objects for startDate and endDate', () => {
    const result = mapDbMilestone(dbMilestone)
    expect(result.startDate).toBeInstanceOf(Date)
    expect(result.endDate).toBeInstanceOf(Date)
  })

  it('parses start date to the correct local year and month', () => {
    const result = mapDbMilestone(dbMilestone)
    // startOfDay normalizes to local midnight, so use local getters (not UTC)
    expect(result.startDate.getFullYear()).toBe(2026)
    expect(result.startDate.getMonth()).toBe(2) // March = 2 (0-indexed)
  })

  it('deja el responsable en null cuando no está asignado', () => {
    const result = mapDbMilestone(dbMilestone)
    expect(result.responsibleId).toBeNull()
    expect(result.responsibleName).toBeNull()
  })

  it('mapea el responsable (usuario y texto libre)', () => {
    const interno = mapDbMilestone({ ...dbMilestone, responsible_id: 'u1' })
    expect(interno.responsibleId).toBe('u1')

    const externo = mapDbMilestone({
      ...dbMilestone,
      responsible_name: 'Proveedor X',
    })
    expect(externo.responsibleName).toBe('Proveedor X')
  })
})

describe('mapDbUserRef', () => {
  it('concatenates first and last name', () => {
    const result = mapDbUserRef(dbUser)
    expect(result.name).toBe('Ana García')
  })

  it('trims name when last_name is null', () => {
    const result = mapDbUserRef({ ...dbUser, last_name: null })
    expect(result.name).toBe('Ana')
  })

  it('maps avatarUrl correctly', () => {
    const result = mapDbUserRef(dbUser)
    expect(result.avatarUrl).toBe('https://example.com/avatar.png')
  })

  it('returns undefined avatarUrl when null', () => {
    const result = mapDbUserRef({ ...dbUser, avatar_url: null })
    expect(result.avatarUrl).toBeUndefined()
  })
})

describe('mapDbProduct', () => {
  it('maps all top-level scalar fields', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.id).toBe('p1')
    expect(result.name).toBe('Mi Producto')
    expect(result.operator).toBe('Movistar')
    expect(result.country).toBe('ES')
    expect(result.language).toBe('es-ES')
    expect(result.status).toBe('PLANNED')
    expect(result.cardColor).toBe('#FF6B6B')
    expect(result.productiveUrl).toBe('https://example.com')
    expect(result.comments).toBe('Test comment')
  })

  it('converts date strings to Date objects', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.startDate).toBeInstanceOf(Date)
    expect(result.endDate).toBeInstanceOf(Date)
    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result.updatedAt).toBeInstanceOf(Date)
  })

  it('maps null URL fields to null', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.vercelDemoUrl).toBeNull()
    expect(result.chatbotUrl).toBeNull()
  })

  it('maps milestones array', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.milestones).toHaveLength(1)
    expect(result.milestones[0].name).toBe('Beta launch')
    expect(result.milestones[0].startDate).toBeInstanceOf(Date)
  })

  it('returns empty milestones when undefined', () => {
    const result = mapDbProduct({ ...dbProduct, milestones: undefined })
    expect(result.milestones).toEqual([])
  })

  it('maps createdBy user reference', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.createdBy?.name).toBe('Ana García')
    expect(result.createdBy?.email).toBe('test@example.com')
  })

  it('returns undefined for null updatedBy', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.updatedBy).toBeUndefined()
  })

  it('uses fallback color when card_color is null', () => {
    const result = mapDbProduct({ ...dbProduct, card_color: null })
    expect(result.cardColor).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })
})

const dbStage: DbProductStage = {
  id: 's1',
  name: 'Diseñar el portal',
  sort_order: 1,
  completed: false,
  completed_at: null,
  completed_by_id: null,
  responsible_id: null,
  responsible_name: null,
  product_id: 'p1',
}

const dbProductType: DbProductType = {
  id: 'pt1',
  name: 'Portal de contenido',
  description: 'Portal con WordPress y chatbot',
  is_system: true,
  url_fields: ['productiveUrl', 'wpContentProdUrl', 'chatbotUrl'],
  created_at: '2026-08-01T10:00:00.000Z',
  updated_at: '2026-08-01T10:00:00.000Z',
  stageTemplates: [
    { id: 't2', name: 'Desarrollar el portal', sort_order: 2, product_type_id: 'pt1' },
    { id: 't1', name: 'Diseñar el portal', sort_order: 1, product_type_id: 'pt1' },
  ],
}

describe('mapDbProductStage', () => {
  it('convierte snake_case a camelCase', () => {
    const result = mapDbProductStage(dbStage)
    expect(result.id).toBe('s1')
    expect(result.name).toBe('Diseñar el portal')
    expect(result.sortOrder).toBe(1)
    expect(result.productId).toBe('p1')
  })

  it('deja completed en false y completedAt en null', () => {
    const result = mapDbProductStage(dbStage)
    expect(result.completed).toBe(false)
    expect(result.completedAt).toBeNull()
    expect(result.completedById).toBeNull()
  })

  it('convierte completed_at a Date cuando la etapa está completa', () => {
    const result = mapDbProductStage({
      ...dbStage,
      completed: true,
      completed_at: '2026-08-10T09:00:00.000Z',
      completed_by_id: 'u1',
    })
    expect(result.completed).toBe(true)
    expect(result.completedAt).toBeInstanceOf(Date)
    expect(result.completedById).toBe('u1')
  })

  it('mapea el responsable como texto libre', () => {
    const result = mapDbProductStage({ ...dbStage, responsible_name: 'Proveedor X' })
    expect(result.responsibleName).toBe('Proveedor X')
  })
})

describe('mapDbStageTemplate', () => {
  it('mapea nombre, orden y tipo', () => {
    const result = mapDbStageTemplate({
      id: 't1',
      name: 'URL de prod',
      sort_order: 3,
      product_type_id: 'pt1',
    })
    expect(result).toEqual({
      id: 't1',
      name: 'URL de prod',
      sortOrder: 3,
      productTypeId: 'pt1',
    })
  })
})

describe('mapDbProductType', () => {
  it('mapea los campos escalares', () => {
    const result = mapDbProductType(dbProductType)
    expect(result.id).toBe('pt1')
    expect(result.name).toBe('Portal de contenido')
    expect(result.isSystem).toBe(true)
    expect(result.createdAt).toBeInstanceOf(Date)
  })

  it('mapea url_fields como array de strings', () => {
    const result = mapDbProductType(dbProductType)
    expect(result.urlFields).toEqual([
      'productiveUrl',
      'wpContentProdUrl',
      'chatbotUrl',
    ])
  })

  it('degrada url_fields inválido a array vacío', () => {
    const result = mapDbProductType({ ...dbProductType, url_fields: null })
    expect(result.urlFields).toEqual([])
  })

  it('descarta entradas no string de url_fields', () => {
    const result = mapDbProductType({ ...dbProductType, url_fields: ['productiveUrl', 42] })
    expect(result.urlFields).toEqual(['productiveUrl'])
  })

  it('ordena las plantillas por sortOrder', () => {
    const result = mapDbProductType(dbProductType)
    expect(result.stageTemplates.map((t) => t.name)).toEqual([
      'Diseñar el portal',
      'Desarrollar el portal',
    ])
  })

  it('devuelve plantilla vacía cuando no vienen etapas', () => {
    const result = mapDbProductType({ ...dbProductType, stageTemplates: undefined })
    expect(result.stageTemplates).toEqual([])
  })
})

describe('mapDbProduct con tipos y etapas', () => {
  it('devuelve stages vacío cuando no vienen etapas', () => {
    const result = mapDbProduct(dbProduct)
    expect(result.stages).toEqual([])
    expect(result.productTypeId).toBeNull()
    expect(result.productType).toBeNull()
  })

  it('mapea y ordena las etapas por sortOrder', () => {
    const result = mapDbProduct({
      ...dbProduct,
      stages: [
        { ...dbStage, id: 's2', name: 'Subir contenido', sort_order: 9 },
        dbStage,
      ],
    })
    expect(result.stages.map((s) => s.name)).toEqual([
      'Diseñar el portal',
      'Subir contenido',
    ])
  })

  it('mapea el tipo de producto embebido', () => {
    const result = mapDbProduct({
      ...dbProduct,
      product_type_id: 'pt1',
      productType: dbProductType,
    })
    expect(result.productTypeId).toBe('pt1')
    expect(result.productType?.name).toBe('Portal de contenido')
  })

  it('ya no expone la URL de test de WordPress', () => {
    const result = mapDbProduct(dbProduct)
    expect('wpContent' + 'TestUrl' in result).toBe(false)
  })
})
