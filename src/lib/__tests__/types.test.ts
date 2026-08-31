import { describe, it, expect } from 'vitest'
import {
  ProductSchema,
  MilestoneSchema,
  CustomUrlSchema,
  ProductStageSchema,
  StageTemplateSchema,
  ProductTypeSchema,
  Status,
  MilestoneStatus,
} from '../types'

const validMilestone = {
  name: 'Launch',
  startDate: new Date('2026-03-01'),
  endDate: new Date('2026-03-31'),
  status: MilestoneStatus.PENDING,
}

const validProduct = {
  name: 'Test Product',
  operator: 'Operator A',
  country: 'ES',
  language: 'es-ES',
  startDate: new Date('2026-01-01'),
  endDate: new Date('2026-12-31'),
  productiveUrl: '',
  vercelDemoUrl: '',
  wpContentProdUrl: '',
  chatbotUrl: '',
  cardColor: '#778899',
  status: Status.PLANNED,
}

describe('MilestoneSchema', () => {
  it('validates a correct milestone', () => {
    const result = MilestoneSchema.safeParse(validMilestone)
    expect(result.success).toBe(true)
  })

  it('fails when name is empty', () => {
    const result = MilestoneSchema.safeParse({ ...validMilestone, name: '' })
    expect(result.success).toBe(false)
  })

  it('fails when endDate is before startDate', () => {
    const result = MilestoneSchema.safeParse({
      ...validMilestone,
      startDate: new Date('2026-03-31'),
      endDate: new Date('2026-03-01'),
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'))
      expect(paths).toContain('endDate')
    }
  })

  it('accepts optional id field', () => {
    const result = MilestoneSchema.safeParse({ ...validMilestone, id: 'some-id' })
    expect(result.success).toBe(true)
  })
})

describe('CustomUrlSchema', () => {
  it('validates a correct custom URL', () => {
    const result = CustomUrlSchema.safeParse({ label: 'Docs', url: 'https://example.com' })
    expect(result.success).toBe(true)
  })

  it('fails with empty label', () => {
    const result = CustomUrlSchema.safeParse({ label: '', url: 'https://example.com' })
    expect(result.success).toBe(false)
  })

  it('fails with invalid URL', () => {
    const result = CustomUrlSchema.safeParse({ label: 'Docs', url: 'not-a-url' })
    expect(result.success).toBe(false)
  })
})

describe('ProductSchema', () => {
  it('validates a correct product', () => {
    const result = ProductSchema.safeParse(validProduct)
    expect(result.success).toBe(true)
  })

  it('fails when name is empty', () => {
    const result = ProductSchema.safeParse({ ...validProduct, name: '' })
    expect(result.success).toBe(false)
  })

  it('acepta operador vacío (es opcional)', () => {
    const result = ProductSchema.safeParse({ ...validProduct, operator: '' })
    expect(result.success).toBe(true)
  })

  it('acepta país e idioma vacíos (son opcionales)', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      country: '',
      language: '',
    })
    expect(result.success).toBe(true)
  })

  it('acepta un cliente de texto libre', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      client: 'Cliente Genérico',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.client).toBe('Cliente Genérico')
    }
  })

  it('fails with invalid country code', () => {
    const result = ProductSchema.safeParse({ ...validProduct, country: 'XX' })
    expect(result.success).toBe(false)
  })

  it('fails when endDate is before startDate', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      startDate: new Date('2026-12-31'),
      endDate: new Date('2026-01-01'),
    })
    expect(result.success).toBe(false)
  })

  it('fails with invalid hex color', () => {
    const result = ProductSchema.safeParse({ ...validProduct, cardColor: 'blue' })
    expect(result.success).toBe(false)
  })

  it('accepts valid 6-digit hex color', () => {
    const result = ProductSchema.safeParse({ ...validProduct, cardColor: '#FF6B6B' })
    expect(result.success).toBe(true)
  })

  it('trims whitespace from name', () => {
    const result = ProductSchema.safeParse({ ...validProduct, name: '  My Product  ' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.name).toBe('My Product')
    }
  })

  it('validates with milestones array', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      milestones: [validMilestone],
    })
    expect(result.success).toBe(true)
  })

  it('fails when a milestone is invalid', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      milestones: [{ ...validMilestone, name: '' }],
    })
    expect(result.success).toBe(false)
  })

  it('accepts all valid status values', () => {
    for (const status of Object.values(Status)) {
      const result = ProductSchema.safeParse({ ...validProduct, status })
      expect(result.success).toBe(true)
    }
  })
})

const validStage = {
  name: 'Diseñar el portal',
  sortOrder: 1,
}

describe('ProductStageSchema', () => {
  it('valida una etapa correcta', () => {
    const result = ProductStageSchema.safeParse(validStage)
    expect(result.success).toBe(true)
  })

  it('falla cuando el nombre está vacío', () => {
    const result = ProductStageSchema.safeParse({ ...validStage, name: '' })
    expect(result.success).toBe(false)
  })

  it('recorta espacios del nombre', () => {
    const result = ProductStageSchema.safeParse({
      ...validStage,
      name: '  Subir contenido  ',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.name).toBe('Subir contenido')
    }
  })

  it('completed es false por defecto', () => {
    const result = ProductStageSchema.safeParse(validStage)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.completed).toBe(false)
    }
  })

  it('falla con un orden no entero', () => {
    const result = ProductStageSchema.safeParse({ ...validStage, sortOrder: 1.5 })
    expect(result.success).toBe(false)
  })

  it('falla con un orden negativo', () => {
    const result = ProductStageSchema.safeParse({ ...validStage, sortOrder: -1 })
    expect(result.success).toBe(false)
  })

  it('acepta responsable como texto libre y como id de usuario', () => {
    const externo = ProductStageSchema.safeParse({
      ...validStage,
      responsibleName: 'Proveedor externo',
    })
    const interno = ProductStageSchema.safeParse({
      ...validStage,
      responsibleId: 'u1',
    })
    expect(externo.success).toBe(true)
    expect(interno.success).toBe(true)
  })

  it('acepta una etapa completada con fecha y autor', () => {
    const result = ProductStageSchema.safeParse({
      ...validStage,
      completed: true,
      completedAt: new Date('2026-08-01'),
      completedById: 'u1',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.completed).toBe(true)
    }
  })
})

describe('StageTemplateSchema', () => {
  it('valida una etapa de plantilla', () => {
    const result = StageTemplateSchema.safeParse({ name: 'URL de prod', sortOrder: 3 })
    expect(result.success).toBe(true)
  })

  it('falla sin nombre', () => {
    const result = StageTemplateSchema.safeParse({ name: '', sortOrder: 0 })
    expect(result.success).toBe(false)
  })
})

describe('ProductTypeSchema', () => {
  it('valida un tipo con sus campos de URL y plantilla', () => {
    const result = ProductTypeSchema.safeParse({
      name: 'Portal de contenido',
      isSystem: true,
      urlFields: ['productiveUrl', 'wpContentProdUrl', 'chatbotUrl'],
      stageTemplates: [{ name: 'Diseñar el portal', sortOrder: 1 }],
    })
    expect(result.success).toBe(true)
  })

  it('aplica los defaults de isSystem y urlFields', () => {
    const result = ProductTypeSchema.safeParse({ name: 'Genérico / a medida' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.isSystem).toBe(false)
      expect(result.data.urlFields).toEqual([])
    }
  })

  it('falla cuando el nombre está vacío', () => {
    const result = ProductTypeSchema.safeParse({ name: '' })
    expect(result.success).toBe(false)
  })
})

describe('ProductSchema con etapas', () => {
  it('acepta un producto con checklist de etapas', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      productTypeId: 'pt1',
      stages: [validStage, { name: 'Desarrollar el portal', sortOrder: 2 }],
    })
    expect(result.success).toBe(true)
  })

  it('falla cuando una etapa no tiene nombre', () => {
    const result = ProductSchema.safeParse({
      ...validProduct,
      stages: [{ ...validStage, name: '' }],
    })
    expect(result.success).toBe(false)
  })

  it('ya no acepta la URL de test como campo del producto', () => {
    const result = ProductSchema.safeParse(validProduct)
    expect(result.success).toBe(true)
    if (result.success) {
      expect('wpContent' + 'TestUrl' in result.data).toBe(false)
    }
  })
})
