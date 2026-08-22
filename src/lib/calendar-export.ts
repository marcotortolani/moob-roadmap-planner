/**
 * Fase 4 — Export del calendario a PDF.
 *
 * Lógica pura del export: presets de rango, generación de la lista de meses,
 * validación del máximo de meses y serialización/parseo de la configuración
 * en query params (la ruta /print/calendar se abre en una pestaña nueva, así
 * que toda la config viaja por la URL).
 *
 * Sin dependencias de React ni del DOM: 100 % testeable.
 */

import {
  addMonths,
  differenceInCalendarMonths,
  format,
  startOfMonth,
  subMonths,
} from 'date-fns'
import type { Product } from './types'

/** Máximo de meses que se pueden exportar de una sola vez. */
export const MAX_EXPORT_MONTHS = 36

/** Clave de mes usada en la URL: `yyyy-MM`. */
const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

export type ExportOrientation = 'landscape' | 'portrait'

export type ExportRangePreset =
  | 'current-month'
  | 'last-3-months'
  | 'last-6-months'
  | 'current-year'
  | 'last-and-current-year'
  | 'custom'

/**
 * Filtros de contenido replicados desde la vista (`useProductFiltering`).
 *
 * NOTA: no se incluyen `year`/`quarter` a propósito — el rango del export ya
 * define la ventana temporal y aplicarlos otra vez recortaría el PDF de forma
 * inesperada.
 */
export interface CalendarExportFilters {
  search: string
  status: string
  operator: string
  country: string
  language: string
  productType: string
}

export interface CalendarExportConfig {
  /** Mes inicial, `yyyy-MM`. */
  from: string
  /** Mes final (inclusive), `yyyy-MM`. */
  to: string
  orientation: ExportOrientation
  /** Portada con título, rango y fecha de generación. */
  cover: boolean
  /** Pintar feriados. */
  holidays: boolean
  /** Pintar milestones dentro de las cards. */
  milestones: boolean
  /** Respetar los filtros activos de la vista (false = todos los productos). */
  useFilters: boolean
  filters: CalendarExportFilters
}

export const EMPTY_EXPORT_FILTERS: CalendarExportFilters = {
  search: '',
  status: 'all',
  operator: 'all',
  country: 'all',
  language: 'all',
  productType: 'all',
}

/* -------------------------------------------------------------------------- */
/* Claves de mes                                                              */
/* -------------------------------------------------------------------------- */

/** Convierte una fecha a clave `yyyy-MM`. */
export function toMonthKey(date: Date): string {
  return format(startOfMonth(date), 'yyyy-MM')
}

/**
 * Parsea una clave `yyyy-MM` al primer día de ese mes (hora local).
 * Devuelve `null` si la clave es inválida.
 */
export function parseMonthKey(key: string): Date | null {
  const match = MONTH_KEY_RE.exec(key ?? '')
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  return new Date(year, month - 1, 1)
}

/* -------------------------------------------------------------------------- */
/* Rangos                                                                     */
/* -------------------------------------------------------------------------- */

export interface MonthRange {
  from: string
  to: string
}

/**
 * Devuelve el rango `{from, to}` de un preset, relativo a `reference`
 * (por defecto, hoy).
 */
export function getPresetRange(
  preset: Exclude<ExportRangePreset, 'custom'>,
  reference: Date = new Date(),
): MonthRange {
  const current = startOfMonth(reference)

  switch (preset) {
    case 'current-month':
      return { from: toMonthKey(current), to: toMonthKey(current) }
    case 'last-3-months':
      return { from: toMonthKey(subMonths(current, 2)), to: toMonthKey(current) }
    case 'last-6-months':
      return { from: toMonthKey(subMonths(current, 5)), to: toMonthKey(current) }
    case 'current-year': {
      const year = reference.getFullYear()
      return { from: `${year}-01`, to: `${year}-12` }
    }
    case 'last-and-current-year': {
      const year = reference.getFullYear()
      return { from: `${year - 1}-01`, to: `${year}-12` }
    }
  }
}

/**
 * Cantidad de meses (inclusive) entre dos claves. Devuelve 0 si alguna clave
 * es inválida o si el rango está invertido.
 */
export function countMonthsInRange(from: string, to: string): number {
  const start = parseMonthKey(from)
  const end = parseMonthKey(to)
  if (!start || !end) return 0
  const diff = differenceInCalendarMonths(end, start)
  return diff < 0 ? 0 : diff + 1
}

export interface RangeValidation {
  valid: boolean
  months: number
  error?: string
}

/** Valida un rango: claves bien formadas, orden correcto y tope de 36 meses. */
export function validateRange(from: string, to: string): RangeValidation {
  const start = parseMonthKey(from)
  const end = parseMonthKey(to)

  if (!start || !end) {
    return { valid: false, months: 0, error: 'El rango de meses no es válido.' }
  }
  if (differenceInCalendarMonths(end, start) < 0) {
    return {
      valid: false,
      months: 0,
      error: 'El mes final no puede ser anterior al inicial.',
    }
  }

  const months = countMonthsInRange(from, to)
  if (months > MAX_EXPORT_MONTHS) {
    return {
      valid: false,
      months,
      error: `El rango no puede superar ${MAX_EXPORT_MONTHS} meses (seleccionaste ${months}).`,
    }
  }

  return { valid: true, months }
}

/**
 * Lista de meses (primer día de cada mes) contenidos en el rango, inclusive.
 * Devuelve `[]` si el rango es inválido; recorta en `MAX_EXPORT_MONTHS`.
 */
export function getMonthsInRange(from: string, to: string): Date[] {
  const start = parseMonthKey(from)
  const end = parseMonthKey(to)
  if (!start || !end) return []

  const diff = differenceInCalendarMonths(end, start)
  if (diff < 0) return []

  const total = Math.min(diff + 1, MAX_EXPORT_MONTHS)
  return Array.from({ length: total }, (_, i) => addMonths(start, i))
}

/* -------------------------------------------------------------------------- */
/* Serialización a query params                                               */
/* -------------------------------------------------------------------------- */

const BOOL_KEYS = {
  cover: 'cover',
  holidays: 'hol',
  milestones: 'ms',
  useFilters: 'uf',
} as const

const FILTER_KEYS: Record<keyof CalendarExportFilters, string> = {
  search: 'q',
  status: 'st',
  operator: 'op',
  country: 'co',
  language: 'la',
  productType: 'pt',
}

function boolParam(value: boolean): string {
  return value ? '1' : '0'
}

function parseBool(value: string | null, fallback: boolean): boolean {
  if (value === '1') return true
  if (value === '0') return false
  return fallback
}

/** Configuración por defecto (mes actual, apaisado, todo incluido). */
export function getDefaultExportConfig(
  reference: Date = new Date(),
): CalendarExportConfig {
  const { from, to } = getPresetRange('current-month', reference)
  return {
    from,
    to,
    orientation: 'landscape',
    cover: true,
    holidays: true,
    milestones: true,
    useFilters: true,
    filters: { ...EMPTY_EXPORT_FILTERS },
  }
}

/** Serializa la config a un query string (sin `?`). */
export function serializeExportConfig(config: CalendarExportConfig): string {
  const params = new URLSearchParams()
  params.set('from', config.from)
  params.set('to', config.to)
  params.set('o', config.orientation)
  params.set(BOOL_KEYS.cover, boolParam(config.cover))
  params.set(BOOL_KEYS.holidays, boolParam(config.holidays))
  params.set(BOOL_KEYS.milestones, boolParam(config.milestones))
  params.set(BOOL_KEYS.useFilters, boolParam(config.useFilters))

  if (config.useFilters) {
    ;(
      Object.keys(FILTER_KEYS) as Array<keyof CalendarExportFilters>
    ).forEach((key) => {
      const value = config.filters[key]
      // Sólo se serializan filtros realmente activos: URL corta y legible.
      if (value && value !== 'all') {
        params.set(FILTER_KEYS[key], value)
      }
    })
  }

  return params.toString()
}

/** URL completa (relativa) de la ruta de impresión para una config dada. */
export function buildPrintUrl(config: CalendarExportConfig): string {
  return `/print/calendar?${serializeExportConfig(config)}`
}

/**
 * Parsea la config desde query params, cayendo en los defaults ante valores
 * ausentes o inválidos. Nunca lanza: la ruta de impresión debe renderizar algo
 * aunque la URL venga rota.
 */
export function parseExportConfig(
  params: URLSearchParams,
  reference: Date = new Date(),
): CalendarExportConfig {
  const defaults = getDefaultExportConfig(reference)

  const rawFrom = params.get('from') ?? ''
  const rawTo = params.get('to') ?? ''
  const from = parseMonthKey(rawFrom) ? rawFrom : defaults.from
  const to = parseMonthKey(rawTo) ? rawTo : defaults.to

  // Rango invertido o excedido → se cae al default para no colgar la impresión.
  const validation = validateRange(from, to)

  const orientationRaw = params.get('o')
  const orientation: ExportOrientation =
    orientationRaw === 'portrait' || orientationRaw === 'landscape'
      ? orientationRaw
      : defaults.orientation

  const useFilters = parseBool(params.get(BOOL_KEYS.useFilters), defaults.useFilters)

  const filters: CalendarExportFilters = { ...EMPTY_EXPORT_FILTERS }
  if (useFilters) {
    ;(
      Object.keys(FILTER_KEYS) as Array<keyof CalendarExportFilters>
    ).forEach((key) => {
      const value = params.get(FILTER_KEYS[key])
      if (value) filters[key] = value
    })
  }

  return {
    from: validation.valid ? from : defaults.from,
    to: validation.valid ? to : defaults.to,
    orientation,
    cover: parseBool(params.get(BOOL_KEYS.cover), defaults.cover),
    holidays: parseBool(params.get(BOOL_KEYS.holidays), defaults.holidays),
    milestones: parseBool(params.get(BOOL_KEYS.milestones), defaults.milestones),
    useFilters,
    filters,
  }
}

/* -------------------------------------------------------------------------- */
/* Filtrado de productos                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Aplica los filtros de contenido del export sobre la lista completa de
 * productos. Espeja el criterio de `useProductFiltering` (mismos campos de
 * búsqueda y mismas comparaciones case-insensitive), menos year/quarter.
 */
export function applyExportFilters(
  products: Product[],
  config: CalendarExportConfig,
): Product[] {
  if (!config.useFilters) return products

  const { search, status, operator, country, language, productType } =
    config.filters
  const term = search.trim().toLowerCase()

  return products.filter((p) => {
    const searchMatch =
      term === '' ||
      p.name.toLowerCase().includes(term) ||
      p.operator.toLowerCase().includes(term) ||
      p.country.toLowerCase().includes(term) ||
      p.language.toLowerCase().includes(term) ||
      String(p.status).toLowerCase().includes(term)

    const statusMatch = status === 'all' || String(p.status) === status
    const operatorMatch =
      operator === 'all' ||
      p.operator.trim().toLowerCase() === operator.trim().toLowerCase()
    const countryMatch =
      country === 'all' ||
      p.country.trim().toLowerCase() === country.trim().toLowerCase()
    const languageMatch =
      language === 'all' ||
      p.language.trim().toLowerCase() === language.trim().toLowerCase()
    const productTypeMatch =
      productType === 'all' || p.productTypeId === productType

    return (
      searchMatch &&
      statusMatch &&
      operatorMatch &&
      countryMatch &&
      languageMatch &&
      productTypeMatch
    )
  })
}

/**
 * Etiqueta legible del rango, para portada y encabezados.
 * Ej.: "agosto 2026" o "enero 2026 — diciembre 2026".
 */
export function formatRangeLabel(
  from: string,
  to: string,
  monthFormatter: (date: Date) => string,
): string {
  const start = parseMonthKey(from)
  const end = parseMonthKey(to)
  if (!start || !end) return ''
  const startLabel = monthFormatter(start)
  const endLabel = monthFormatter(end)
  return startLabel === endLabel ? startLabel : `${startLabel} — ${endLabel}`
}
