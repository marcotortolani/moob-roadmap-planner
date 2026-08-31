import { useMemo, useCallback } from 'react'
import { format, startOfWeek, addDays, getDay } from 'date-fns'
import { es } from 'date-fns/locale'
import { CalendarDayCell } from './calendar-day-cell'
import { isBusinessDay } from '@/lib/business-days'
import {
  buildProductCardTypes,
  cardTypeKey,
  findMilestonesForDay,
  getHolidaysForDay,
  getProductsForDay as getProductsForDayPure,
} from '@/lib/calendar-layout'
import type { Product, Milestone, Holiday, DragCardType } from '@/lib/types'

interface DragState {
  productId: string
  type: 'first' | 'last'
  originalDate: Date
  originalDuration: number
}

interface PreviewDates {
  productId: string
  startDate: Date
  endDate: Date
}

interface CalendarGridProps {
  daysInMonth: Date[]
  currentMonth: Date
  products: Product[]
  holidays: Holiday[]
  onSelectProduct: (product: Product) => void
  dragState: DragState | null
  previewDates: PreviewDates | null
  canEditProducts: boolean
}

export function CalendarGrid({
  daysInMonth,
  currentMonth,
  products,
  holidays,
  onSelectProduct,
  dragState,
  previewDates,
  canEditProducts,
}: CalendarGridProps) {
  const weekDays = useMemo(() => {
    const firstDayOfWeek = startOfWeek(new Date(), {
      locale: es,
      weekStartsOn: 1,
    })
    return Array.from({ length: 5 }).map((_, i) =>
      format(addDays(firstDayOfWeek, i), 'eeee', { locale: es }),
    )
  }, [])

  const shortWeekDays = useMemo(() => {
    return weekDays.map((day) => day.slice(0, 3))
  }, [weekDays])

  // Memoize business day checks for performance
  const businessDayMap = useMemo(() => {
    const map = new Map<string, boolean>()
    daysInMonth.forEach((day) => {
      map.set(format(day, 'yyyy-MM-dd'), isBusinessDay(day, holidays))
    })
    return map
  }, [daysInMonth, holidays])

  // Memoize card types for each product-day combination.
  // La lógica de solapamiento vive en @/lib/calendar-layout para compartirla
  // con la vista de impresión (/print/calendar) sin duplicarla.
  const productCardTypes = useMemo(
    () => buildProductCardTypes(products, holidays),
    [products, holidays],
  )

  const getProductsForDay = useCallback(
    (day: Date): Product[] => getProductsForDayPure(products, day),
    [products],
  )

  const getMilestonesForDay = useCallback(
    (day: Date, productId: string): Milestone[] => {
      const product = products.find((p) => p.id === productId)
      return product ? findMilestonesForDay(product, day) : []
    },
    [products],
  )

  const getProductCardType = (
    product: Product,
    currentDay: Date,
  ): DragCardType => {
    return productCardTypes.get(cardTypeKey(product.id, currentDay)) || 'middle'
  }

  return (
    <div className="grid grid-cols-5 flex-1" role="grid">
      {weekDays.map((day) => (
        <div
          key={day}
          className="hidden sm:block border-b-3 border-black bg-neo-gray-light p-4 text-center"
          role="columnheader"
        >
          <h3 className="text-xl font-black uppercase">{day}</h3>
        </div>
      ))}

      {shortWeekDays.map((day) => (
        <div
          key={day}
          className="sm:hidden border-b-3 border-black bg-neo-gray-light p-2 text-center"
          role="columnheader"
        >
          <h3 className="text-lg font-black uppercase">{day}</h3>
        </div>
      ))}

      {daysInMonth.map((day) => {
        const dayOfWeek = getDay(day)
        if (dayOfWeek === 0 || dayOfWeek === 6) {
          return null
        }

        // Get ALL holidays for this day (can be multiple)
        const dayHolidays = getHolidaysForDay(holidays, day)
        const productEvents =
          dayHolidays.length === 0 ? getProductsForDay(day) : []

        return (
          <CalendarDayCell
            key={day.toString()}
            day={day}
            currentMonth={currentMonth}
            dayHolidays={dayHolidays}
            productEvents={productEvents}
            getMilestonesForDay={getMilestonesForDay}
            onSelectProduct={onSelectProduct}
            getProductCardType={getProductCardType}
            businessDayMap={businessDayMap}
            dragState={dragState}
            previewDates={previewDates}
            holidays={holidays}
            canEditProducts={canEditProducts}
          />
        )
      })}
    </div>
  )
}
