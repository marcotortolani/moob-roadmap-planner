/**
 * Lógica pura de layout del calendario, compartida entre la vista interactiva
 * (`src/components/calendar/calendar-grid.tsx`) y la vista de impresión
 * (`/print/calendar`).
 *
 * Se extrajo tal cual estaba dentro de `CalendarGrid` para no duplicar el
 * cálculo de solapamiento de productos. El comportamiento es idéntico.
 */

import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isWithinInterval,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { es } from 'date-fns/locale'
import { getBusinessDaysInRange } from './business-days'
import type { DragCardType, Holiday, Milestone, Product } from './types'

/**
 * Días que se muestran en la grilla de un mes: desde el lunes de la primera
 * semana hasta el domingo de la última (los fines de semana se descartan al
 * renderizar, la grilla es de 5 columnas).
 */
export function getMonthGridDays(month: Date): Date[] {
  const monthStart = startOfMonth(month)
  const monthEnd = endOfMonth(month)
  const start = startOfWeek(monthStart, { locale: es, weekStartsOn: 1 })
  const end = endOfWeek(monthEnd, { locale: es, weekStartsOn: 1 })
  return eachDayOfInterval({ start, end })
}

/** Clave del mapa de tipos de card: `${productId}-${yyyy-MM-dd}`. */
export function cardTypeKey(productId: string, day: Date): string {
  return `${productId}-${format(day, 'yyyy-MM-dd')}`
}

/**
 * Mapa `${productId}-${fecha}` → tipo de card (first / middle / last / single).
 *
 * Marca TODOS los días del rango del producto, pero sólo los días laborables
 * (que excluyen fines de semana y feriados) pueden ser extremos: eso mantiene
 * alineado lo que se pinta con lo que se puede arrastrar.
 */
export function buildProductCardTypes(
  products: Product[],
  holidays: Holiday[],
): Map<string, DragCardType> {
  const types = new Map<string, DragCardType>()

  products.forEach((product) => {
    const businessDays = getBusinessDaysInRange(
      product.startDate,
      product.endDate,
      holidays,
    )

    const allDays = eachDayOfInterval({
      start: product.startDate,
      end: product.endDate,
    })

    allDays.forEach((day) => {
      const key = cardTypeKey(product.id, day)
      const businessDayIndex = businessDays.findIndex((bd) =>
        isSameDay(bd, day),
      )

      if (businessDayIndex === -1) {
        types.set(key, 'middle')
      } else if (businessDays.length === 1) {
        types.set(key, 'single')
      } else if (businessDayIndex === 0) {
        types.set(key, 'first')
      } else if (businessDayIndex === businessDays.length - 1) {
        types.set(key, 'last')
      } else {
        types.set(key, 'middle')
      }
    })
  })

  return types
}

/**
 * Productos activos en un día. Normaliza a inicio de día para evitar problemas
 * de zona horaria.
 */
export function getProductsForDay(products: Product[], day: Date): Product[] {
  const normalizedDay = startOfDay(day)
  return products.filter((p) => {
    const normalizedStart = startOfDay(p.startDate)
    const normalizedEnd = startOfDay(p.endDate)
    return isWithinInterval(normalizedDay, {
      start: normalizedStart,
      end: normalizedEnd,
    })
  })
}

/** Feriados que caen en un día (pueden ser varios). */
export function getHolidaysForDay(holidays: Holiday[], day: Date): Holiday[] {
  return holidays.filter((h) => isSameDay(startOfDay(h.date), startOfDay(day)))
}

/** Milestone de un producto que arranca en ese día, si existe. */
export function findMilestoneForDay(
  product: Product,
  day: Date,
): Milestone | undefined {
  return product.milestones.find((m) => isSameDay(m.startDate, day))
}

/**
 * Todas las etapas (milestones) de un producto activas ESE día, es decir cuyo
 * rango [startDate, endDate] incluye el día. Se normaliza a inicio de día para
 * evitar problemas de zona horaria. Ordenadas por fecha de inicio.
 */
export function findMilestonesForDay(
  product: Product,
  day: Date,
): Milestone[] {
  const normalizedDay = startOfDay(day)
  return product.milestones
    .filter((m) => {
      const start = startOfDay(m.startDate)
      const end = startOfDay(m.endDate)
      return isWithinInterval(normalizedDay, { start, end })
    })
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
}
