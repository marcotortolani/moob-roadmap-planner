import { describe, it, expect } from 'vitest'
import {
  MAX_EXPORT_MONTHS,
  EMPTY_EXPORT_FILTERS,
  toMonthKey,
  parseMonthKey,
  getPresetRange,
  countMonthsInRange,
  validateRange,
  getMonthsInRange,
  serializeExportConfig,
  parseExportConfig,
  buildPrintUrl,
  getDefaultExportConfig,
  applyExportFilters,
  formatRangeLabel,
  type CalendarExportConfig,
} from '../calendar-export'
import { Status, type Product } from '../types'

const REF = new Date(2026, 7, 15) // 15 de agosto de 2026

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: overrides.id ?? 'p1',
    name: 'Portal Alpha',
    operator: 'Claro',
    country: 'Argentina',
    language: 'Español',
    startDate: new Date(2026, 7, 3),
    endDate: new Date(2026, 7, 10),
    productiveUrl: null,
    vercelDemoUrl: null,
    wpContentProdUrl: null,
    chatbotUrl: null,
    comments: null,
    cardColor: '#336699',
    status: Status.PLANNED,
    productTypeId: null,
    milestones: [],
    customUrls: [],
    stages: [],
    createdAt: new Date(2026, 0, 1),
    createdBy: { id: 'u1', name: 'Test', email: 't@t.com', role: 'ADMIN' },
    updatedAt: null,
    updatedBy: null,
    ...overrides,
  } as Product
}

describe('claves de mes', () => {
  it('toMonthKey normaliza al primer día del mes', () => {
    expect(toMonthKey(new Date(2026, 7, 31))).toBe('2026-08')
    expect(toMonthKey(new Date(2026, 0, 1))).toBe('2026-01')
  })

  it('parseMonthKey devuelve el primer día del mes', () => {
    const d = parseMonthKey('2026-03')
    expect(d).toBeInstanceOf(Date)
    expect(d!.getFullYear()).toBe(2026)
    expect(d!.getMonth()).toBe(2)
    expect(d!.getDate()).toBe(1)
  })

  it('parseMonthKey rechaza claves inválidas', () => {
    expect(parseMonthKey('2026-13')).toBeNull()
    expect(parseMonthKey('2026-00')).toBeNull()
    expect(parseMonthKey('26-01')).toBeNull()
    expect(parseMonthKey('2026-1')).toBeNull()
    expect(parseMonthKey('')).toBeNull()
    expect(parseMonthKey('hola')).toBeNull()
  })
})

describe('presets de rango', () => {
  it('mes actual', () => {
    expect(getPresetRange('current-month', REF)).toEqual({
      from: '2026-08',
      to: '2026-08',
    })
  })

  it('últimos 3 meses incluye el actual', () => {
    expect(getPresetRange('last-3-months', REF)).toEqual({
      from: '2026-06',
      to: '2026-08',
    })
    expect(countMonthsInRange('2026-06', '2026-08')).toBe(3)
  })

  it('últimos 6 meses incluye el actual', () => {
    expect(getPresetRange('last-6-months', REF)).toEqual({
      from: '2026-03',
      to: '2026-08',
    })
    expect(countMonthsInRange('2026-03', '2026-08')).toBe(6)
  })

  it('últimos 3 meses cruza el año', () => {
    expect(getPresetRange('last-3-months', new Date(2026, 0, 10))).toEqual({
      from: '2025-11',
      to: '2026-01',
    })
  })

  it('año actual', () => {
    expect(getPresetRange('current-year', REF)).toEqual({
      from: '2026-01',
      to: '2026-12',
    })
  })

  it('año pasado + actual son 24 meses', () => {
    const range = getPresetRange('last-and-current-year', REF)
    expect(range).toEqual({ from: '2025-01', to: '2026-12' })
    expect(countMonthsInRange(range.from, range.to)).toBe(24)
  })

  it('todos los presets están dentro del máximo permitido', () => {
    const presets = [
      'current-month',
      'last-3-months',
      'last-6-months',
      'current-year',
      'last-and-current-year',
    ] as const
    presets.forEach((preset) => {
      const { from, to } = getPresetRange(preset, REF)
      expect(validateRange(from, to).valid).toBe(true)
    })
  })
})

describe('countMonthsInRange', () => {
  it('cuenta inclusive', () => {
    expect(countMonthsInRange('2026-08', '2026-08')).toBe(1)
    expect(countMonthsInRange('2026-01', '2026-12')).toBe(12)
    expect(countMonthsInRange('2025-01', '2026-12')).toBe(24)
  })

  it('devuelve 0 con rango invertido o inválido', () => {
    expect(countMonthsInRange('2026-12', '2026-01')).toBe(0)
    expect(countMonthsInRange('nope', '2026-01')).toBe(0)
  })
})

describe('validateRange', () => {
  it('acepta un rango normal', () => {
    const result = validateRange('2026-01', '2026-06')
    expect(result.valid).toBe(true)
    expect(result.months).toBe(6)
    expect(result.error).toBeUndefined()
  })

  it('acepta exactamente el máximo', () => {
    const result = validateRange('2024-01', '2026-12') // 36 meses
    expect(result.months).toBe(MAX_EXPORT_MONTHS)
    expect(result.valid).toBe(true)
  })

  it('rechaza un mes más que el máximo', () => {
    const result = validateRange('2023-12', '2026-12') // 37 meses
    expect(result.months).toBe(37)
    expect(result.valid).toBe(false)
    expect(result.error).toContain('36')
  })

  it('rechaza rango invertido', () => {
    const result = validateRange('2026-12', '2026-01')
    expect(result.valid).toBe(false)
    expect(result.error).toContain('anterior')
  })

  it('rechaza claves inválidas', () => {
    expect(validateRange('2026-99', '2026-01').valid).toBe(false)
  })
})

describe('getMonthsInRange', () => {
  it('genera un mes por elemento, en orden', () => {
    const months = getMonthsInRange('2026-11', '2027-02')
    expect(months).toHaveLength(4)
    expect(months.map(toMonthKey)).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ])
  })

  it('un solo mes', () => {
    expect(getMonthsInRange('2026-08', '2026-08').map(toMonthKey)).toEqual([
      '2026-08',
    ])
  })

  it('rango inválido o invertido devuelve vacío', () => {
    expect(getMonthsInRange('2026-08', '2026-07')).toEqual([])
    expect(getMonthsInRange('x', '2026-07')).toEqual([])
  })

  it('recorta en el máximo de meses', () => {
    expect(getMonthsInRange('2020-01', '2030-12')).toHaveLength(
      MAX_EXPORT_MONTHS,
    )
  })

  it('cada elemento es el primer día del mes', () => {
    getMonthsInRange('2026-01', '2026-04').forEach((d) => {
      expect(d.getDate()).toBe(1)
    })
  })
})

describe('serialización de la config', () => {
  const base: CalendarExportConfig = {
    from: '2026-06',
    to: '2026-08',
    orientation: 'landscape',
    cover: true,
    holidays: true,
    milestones: false,
    useFilters: true,
    filters: {
      ...EMPTY_EXPORT_FILTERS,
      operator: 'Claro',
      status: 'LIVE',
    },
  }

  it('round-trip conserva la config', () => {
    const parsed = parseExportConfig(
      new URLSearchParams(serializeExportConfig(base)),
      REF,
    )
    expect(parsed).toEqual(base)
  })

  it('round-trip con orientación vertical y sin portada', () => {
    const config: CalendarExportConfig = {
      ...base,
      orientation: 'portrait',
      cover: false,
      holidays: false,
      milestones: true,
    }
    const parsed = parseExportConfig(
      new URLSearchParams(serializeExportConfig(config)),
      REF,
    )
    expect(parsed).toEqual(config)
  })

  it('no serializa filtros cuando useFilters es false', () => {
    const qs = serializeExportConfig({ ...base, useFilters: false })
    expect(qs).toContain('uf=0')
    expect(qs).not.toContain('op=')
    expect(qs).not.toContain('st=')
  })

  it('omite los filtros en "all"', () => {
    const qs = serializeExportConfig({
      ...base,
      filters: { ...EMPTY_EXPORT_FILTERS },
    })
    expect(qs).not.toContain('op=')
    expect(qs).not.toContain('co=')
  })

  it('escapa valores con caracteres especiales', () => {
    const config: CalendarExportConfig = {
      ...base,
      filters: { ...EMPTY_EXPORT_FILTERS, search: 'portal & más' },
    }
    const parsed = parseExportConfig(
      new URLSearchParams(serializeExportConfig(config)),
      REF,
    )
    expect(parsed.filters.search).toBe('portal & más')
  })

  it('buildPrintUrl apunta a la ruta de impresión', () => {
    const url = buildPrintUrl(base)
    expect(url.startsWith('/print/calendar?')).toBe(true)
    expect(url).toContain('from=2026-06')
    expect(url).toContain('to=2026-08')
  })
})

describe('parseExportConfig — tolerancia a URLs rotas', () => {
  it('sin params devuelve los defaults', () => {
    const parsed = parseExportConfig(new URLSearchParams(''), REF)
    expect(parsed).toEqual(getDefaultExportConfig(REF))
  })

  it('claves de mes inválidas caen al default', () => {
    const parsed = parseExportConfig(
      new URLSearchParams('from=abc&to=2026-99'),
      REF,
    )
    expect(parsed.from).toBe('2026-08')
    expect(parsed.to).toBe('2026-08')
  })

  it('rango que excede el máximo cae al default', () => {
    const parsed = parseExportConfig(
      new URLSearchParams('from=2000-01&to=2030-12'),
      REF,
    )
    expect(parsed.from).toBe('2026-08')
    expect(parsed.to).toBe('2026-08')
  })

  it('rango invertido cae al default', () => {
    const parsed = parseExportConfig(
      new URLSearchParams('from=2026-12&to=2026-01'),
      REF,
    )
    expect(parsed.from).toBe('2026-08')
  })

  it('orientación desconocida cae a apaisado', () => {
    expect(parseExportConfig(new URLSearchParams('o=diagonal'), REF).orientation).toBe(
      'landscape',
    )
  })

  it('booleanos ausentes usan el default (todo activado)', () => {
    const parsed = parseExportConfig(new URLSearchParams('from=2026-08&to=2026-08'), REF)
    expect(parsed.cover).toBe(true)
    expect(parsed.holidays).toBe(true)
    expect(parsed.milestones).toBe(true)
    expect(parsed.useFilters).toBe(true)
  })

  it('ignora filtros cuando uf=0', () => {
    const parsed = parseExportConfig(new URLSearchParams('uf=0&op=Claro'), REF)
    expect(parsed.useFilters).toBe(false)
    expect(parsed.filters).toEqual(EMPTY_EXPORT_FILTERS)
  })
})

describe('applyExportFilters', () => {
  const products = [
    makeProduct({ id: 'a', name: 'Alpha', operator: 'Claro', country: 'Argentina' }),
    makeProduct({
      id: 'b',
      name: 'Beta',
      operator: 'Movistar',
      country: 'Chile',
      status: Status.LIVE,
    }),
    makeProduct({
      id: 'c',
      name: 'Gamma',
      operator: 'claro',
      country: 'Perú',
      productTypeId: 'type-1',
    }),
  ]

  const config = (
    overrides: Partial<CalendarExportConfig> = {},
  ): CalendarExportConfig => ({
    ...getDefaultExportConfig(REF),
    ...overrides,
  })

  it('devuelve todo si useFilters es false', () => {
    expect(
      applyExportFilters(products, config({ useFilters: false })),
    ).toHaveLength(3)
  })

  it('sin filtros activos devuelve todo', () => {
    expect(applyExportFilters(products, config())).toHaveLength(3)
  })

  it('filtra por operador ignorando mayúsculas', () => {
    const result = applyExportFilters(
      products,
      config({ filters: { ...EMPTY_EXPORT_FILTERS, operator: 'Claro' } }),
    )
    expect(result.map((p) => p.id)).toEqual(['a', 'c'])
  })

  it('filtra por status', () => {
    const result = applyExportFilters(
      products,
      config({ filters: { ...EMPTY_EXPORT_FILTERS, status: 'LIVE' } }),
    )
    expect(result.map((p) => p.id)).toEqual(['b'])
  })

  it('filtra por país', () => {
    const result = applyExportFilters(
      products,
      config({ filters: { ...EMPTY_EXPORT_FILTERS, country: 'Chile' } }),
    )
    expect(result.map((p) => p.id)).toEqual(['b'])
  })

  it('filtra por tipo de producto', () => {
    const result = applyExportFilters(
      products,
      config({ filters: { ...EMPTY_EXPORT_FILTERS, productType: 'type-1' } }),
    )
    expect(result.map((p) => p.id)).toEqual(['c'])
  })

  it('busca por texto en varios campos', () => {
    expect(
      applyExportFilters(
        products,
        config({ filters: { ...EMPTY_EXPORT_FILTERS, search: 'gam' } }),
      ).map((p) => p.id),
    ).toEqual(['c'])
    expect(
      applyExportFilters(
        products,
        config({ filters: { ...EMPTY_EXPORT_FILTERS, search: 'movistar' } }),
      ).map((p) => p.id),
    ).toEqual(['b'])
  })

  it('combina filtros', () => {
    const result = applyExportFilters(
      products,
      config({
        filters: {
          ...EMPTY_EXPORT_FILTERS,
          operator: 'Claro',
          country: 'Perú',
        },
      }),
    )
    expect(result.map((p) => p.id)).toEqual(['c'])
  })

  it('no muta el array original', () => {
    const copy = [...products]
    applyExportFilters(products, config({ filters: { ...EMPTY_EXPORT_FILTERS, status: 'LIVE' } }))
    expect(products).toEqual(copy)
  })
})

describe('formatRangeLabel', () => {
  const fmt = (d: Date) => `${d.getMonth() + 1}/${d.getFullYear()}`

  it('un solo mes no se repite', () => {
    expect(formatRangeLabel('2026-08', '2026-08', fmt)).toBe('8/2026')
  })

  it('rango muestra ambos extremos', () => {
    expect(formatRangeLabel('2026-06', '2026-08', fmt)).toBe('6/2026 — 8/2026')
  })

  it('rango inválido devuelve vacío', () => {
    expect(formatRangeLabel('x', '2026-08', fmt)).toBe('')
  })
})
