/**
 * Lógica pura de layout del calendario, compartida entre la vista interactiva
 * (`src/components/calendar/calendar-grid.tsx`) y la vista de impresión
 * (`/print/calendar`).
 *
 * Se extrajo tal cual estaba dentro de `CalendarGrid` para no duplicar el
 * cálculo de solapamiento de productos. El comportamiento es idéntico.
 */

import {
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getDay,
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
  const firstWeekStart = startOfWeek(monthStart, { locale: es, weekStartsOn: 1 })

  // Si el mes arranca en sábado o domingo, la semana de relleno (su lunes a
  // viernes) queda 100% en el mes anterior y, como el fin de semana no se
  // muestra, se vería una fila entera sin ningún día del mes actual. En ese
  // caso se arranca directamente en el lunes siguiente.
  const startWeekday = getDay(monthStart)
  const start =
    startWeekday === 0 || startWeekday === 6
      ? addWeeks(firstWeekStart, 1)
      : firstWeekStart
  const end = endOfWeek(monthEnd, { locale: es, weekStartsOn: 1 })
  return eachDayOfInterval({ start, end })
}

/** Clave del mapa de tipos de card: `${productId}-${yyyy-MM-dd}`. */
export function cardTypeKey(productId: string, day: Date): string {
  return `${productId}-${format(day, 'yyyy-MM-dd')}`
}

/**
 * ¿El producto tiene actividad ESE día en el calendario?
 *
 * - Si el producto tiene etapas (milestones) cargadas: sólo está activo los días
 *   cubiertos por alguna etapa. Los "baches" entre etapas (tiempo en proceso
 *   pero sin tarea activa) NO se muestran en el calendario.
 * - Si el producto NO tiene etapas: se muestra en todo su rango inicio→fin
 *   (fallback), para que un producto recién creado no desaparezca.
 */
export function isProductActiveOnDay(product: Product, day: Date): boolean {
  const normalizedDay = startOfDay(day)
  if (product.milestones.length === 0) {
    return isWithinInterval(normalizedDay, {
      start: startOfDay(product.startDate),
      end: startOfDay(product.endDate),
    })
  }
  return findMilestonesForDay(product, day).length > 0
}

/**
 * Mapa `${productId}-${fecha}` → tipo de card (first / middle / last / single).
 *
 * Sólo marca los días LABORABLES en los que el producto está activo (ver
 * `isProductActiveOnDay`). Cada tramo contiguo de días activos recibe sus
 * extremos (first/last) de forma independiente, así un producto con baches se
 * ve como varios bloques separados en vez de una única barra continua. Los fines
 * de semana se saltean naturalmente (no están en los días laborables), por lo
 * que una etapa de viernes a lunes se dibuja continua a través del finde.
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
    const activeFlags = businessDays.map((d) => isProductActiveOnDay(product, d))

    businessDays.forEach((day, i) => {
      if (!activeFlags[i]) return // día inactivo: el producto no se renderiza ahí

      const prevActive = i > 0 && activeFlags[i - 1]
      const nextActive = i < businessDays.length - 1 && activeFlags[i + 1]

      let type: DragCardType
      if (!prevActive && !nextActive) type = 'single'
      else if (!prevActive) type = 'first'
      else if (!nextActive) type = 'last'
      else type = 'middle'

      types.set(cardTypeKey(product.id, day), type)
    })
  })

  return types
}

/**
 * Productos con actividad en un día (ver `isProductActiveOnDay`). Los días de
 * bache (en proceso pero sin etapa activa) no devuelven el producto.
 */
export function getProductsForDay(products: Product[], day: Date): Product[] {
  return products.filter((p) => isProductActiveOnDay(p, day))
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
