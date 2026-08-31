'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { Printer } from 'lucide-react'
import { useProducts, useHolidays } from '@/hooks/queries'
import { buildProductCardTypes } from '@/lib/calendar-layout'
import {
  applyExportFilters,
  formatRangeLabel,
  getMonthsInRange,
  parseExportConfig,
} from '@/lib/calendar-export'
import { PrintCalendarMonth } from '@/components/print/print-calendar-month'

const monthLabel = (date: Date) => format(date, 'MMMM yyyy', { locale: es })

export function PrintCalendarClient() {
  const searchParams = useSearchParams()
  const config = useMemo(
    () => parseExportConfig(new URLSearchParams(searchParams.toString())),
    [searchParams],
  )

  const { data: allProducts = [], isPending: productsLoading } = useProducts()
  const { data: holidays = [], isPending: holidaysLoading } = useHolidays()

  const isLoading = productsLoading || holidaysLoading

  const months = useMemo(
    () => getMonthsInRange(config.from, config.to),
    [config.from, config.to],
  )

  const products = useMemo(
    () => applyExportFilters(allProducts, config),
    [allProducts, config],
  )

  const cardTypes = useMemo(
    () => buildProductCardTypes(products, holidays),
    [products, holidays],
  )

  // La página de impresión siempre se renderiza en claro: si el usuario tiene
  // dark mode activo, la clase heredada del layout raíz se saca en esta pestaña.
  useEffect(() => {
    document.documentElement.classList.remove('dark')
  }, [])

  // Auto-print una sola vez, cuando los datos ya están y el render se estabilizó.
  const hasPrinted = useRef(false)
  const [autoPrintDone, setAutoPrintDone] = useState(false)

  useEffect(() => {
    if (isLoading || hasPrinted.current) return
    hasPrinted.current = true
    // Delay para dar tiempo a que carguen las fuentes y se pinte la grilla.
    const timer = window.setTimeout(() => {
      setAutoPrintDone(true)
      window.print()
    }, 600)
    return () => window.clearTimeout(timer)
  }, [isLoading])

  const rangeLabel = formatRangeLabel(config.from, config.to, monthLabel)
  const pageSize = `A4 ${config.orientation}`

  return (
    <div className="print-root">
      {/* @page no se puede expresar con Tailwind: se inyecta según la
          orientación elegida en el modal. */}
      <style>{`@page { size: ${pageSize}; margin: 10mm; }`}</style>

      <div className="print-toolbar print-hide">
        <div>
          <strong>Roadmap Planner</strong>
          <span className="print-toolbar-range"> · {rangeLabel}</span>
          <span className="print-toolbar-range">
            {' '}
            · {months.length} {months.length === 1 ? 'mes' : 'meses'} ·{' '}
            {config.orientation === 'landscape' ? 'apaisado' : 'vertical'}
          </span>
        </div>
        <button
          type="button"
          className="print-toolbar-button"
          onClick={() => window.print()}
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          Imprimir / Guardar PDF
        </button>
      </div>

      {isLoading ? (
        <p className="print-status print-hide">Cargando datos del roadmap…</p>
      ) : (
        <>
          {config.cover && (
            <section className="print-cover">
              <p className="print-cover-eyebrow">Roadmap Planner</p>
              <h1 className="print-cover-title">Calendario de Roadmap</h1>
              <p className="print-cover-range">{rangeLabel}</p>
              <dl className="print-cover-meta">
                <div>
                  <dt>Meses incluidos</dt>
                  <dd>{months.length}</dd>
                </div>
                <div>
                  <dt>Productos</dt>
                  <dd>{products.length}</dd>
                </div>
                <div>
                  <dt>Feriados</dt>
                  <dd>{config.holidays ? 'Incluidos' : 'Excluidos'}</dd>
                </div>
                <div>
                  <dt>Etapas</dt>
                  <dd>{config.milestones ? 'Incluidos' : 'Excluidos'}</dd>
                </div>
                <div>
                  <dt>Filtros</dt>
                  <dd>
                    {config.useFilters
                      ? 'Filtros de la vista aplicados'
                      : 'Todos los productos'}
                  </dd>
                </div>
                <div>
                  <dt>Generado</dt>
                  <dd>
                    {format(new Date(), "d 'de' MMMM 'de' yyyy, HH:mm", {
                      locale: es,
                    })}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {months.length === 0 ? (
            <p className="print-status">
              El rango solicitado no es válido. Volvé al calendario y generá el
              PDF de nuevo.
            </p>
          ) : (
            months.map((month) => (
              <PrintCalendarMonth
                key={month.toISOString()}
                month={month}
                products={products}
                holidays={holidays}
                cardTypes={cardTypes}
                showHolidays={config.holidays}
                showMilestones={config.milestones}
              />
            ))
          )}

          {autoPrintDone && (
            <p className="print-status print-hide">
              Si cerraste el diálogo de impresión, usá el botón
              &quot;Imprimir / Guardar PDF&quot; de arriba.
            </p>
          )}
        </>
      )}
    </div>
  )
}
