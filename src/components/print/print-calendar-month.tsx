'use client'

import { format, getDay, isSameMonth } from 'date-fns'
import { es } from 'date-fns/locale'
import {
  cardTypeKey,
  findMilestoneForDay,
  getHolidaysForDay,
  getMonthGridDays,
  getProductsForDay,
} from '@/lib/calendar-layout'
import { isBusinessDay } from '@/lib/business-days'
import type { DragCardType, Holiday, Product } from '@/lib/types'

interface PrintCalendarMonthProps {
  month: Date
  products: Product[]
  holidays: Holiday[]
  /** Mapa de tipos de card (buildProductCardTypes), compartido con la vista. */
  cardTypes: Map<string, DragCardType>
  showHolidays: boolean
  showMilestones: boolean
}

const WEEK_DAY_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes']

/**
 * Grilla mensual sólo para impresión: sin drag & drop, sin tooltips, sin
 * framer-motion y sin tokens de tema (colores literales para que el PDF salga
 * igual en modo claro y oscuro).
 *
 * El JSX es propio, pero toda la lógica de solapamiento y de qué se pinta en
 * cada día viene de `@/lib/calendar-layout`, la misma que usa la vista
 * interactiva.
 */
export function PrintCalendarMonth({
  month,
  products,
  holidays,
  cardTypes,
  showHolidays,
  showMilestones,
}: PrintCalendarMonthProps) {
  const days = getMonthGridDays(month)
  const effectiveHolidays = showHolidays ? holidays : []

  return (
    <section className="print-month">
      <h2 className="print-month-title">
        {format(month, 'MMMM yyyy', { locale: es })}
      </h2>

      <div className="print-grid">
        {WEEK_DAY_LABELS.map((label) => (
          <div key={label} className="print-weekday">
            {label}
          </div>
        ))}

        {days.map((day) => {
          const dayOfWeek = getDay(day)
          if (dayOfWeek === 0 || dayOfWeek === 6) return null

          // Los feriados se calculan siempre contra la lista real para que el
          // sombreado de día no laborable siga siendo correcto; `showHolidays`
          // sólo controla si se muestran los nombres.
          const dayHolidays = getHolidaysForDay(effectiveHolidays, day)
          const hasHolidays = dayHolidays.length > 0
          const dayProducts = hasHolidays ? [] : getProductsForDay(products, day)
          const outsideMonth = !isSameMonth(day, month)
          const nonBusiness = !isBusinessDay(day, holidays)

          const classNames = ['print-cell']
          if (outsideMonth) classNames.push('print-cell-outside')
          if (hasHolidays) classNames.push('print-cell-holiday')
          else if (nonBusiness) classNames.push('print-cell-nonbusiness')

          return (
            <div key={day.toISOString()} className={classNames.join(' ')}>
              <span className="print-day-number">{format(day, 'd')}</span>

              {hasHolidays && (
                <div className="print-holiday-list">
                  {dayHolidays.map((holiday) => (
                    <span key={holiday.id} className="print-holiday-name">
                      {holiday.name}
                    </span>
                  ))}
                </div>
              )}

              {dayProducts.map((product) => {
                const type =
                  cardTypes.get(cardTypeKey(product.id, day)) ?? 'middle'
                const milestone = showMilestones
                  ? findMilestoneForDay(product, day)
                  : undefined
                const isEdge =
                  type === 'first' || type === 'last' || type === 'single'

                return (
                  <div
                    key={product.id}
                    className="print-product-card"
                    style={{
                      backgroundColor: product.cardColor,
                      // Los extremos del rango se marcan con un borde más
                      // grueso, igual que en pantalla los días arrastrables.
                      borderWidth: isEdge ? '1.5pt' : '0.75pt',
                    }}
                  >
                    <span className="print-product-name">{product.name}</span>
                    <span className="print-product-meta">
                      {product.operator} / {product.country}
                    </span>
                    {milestone && (
                      <span className="print-product-milestone">
                        {milestone.name}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}
