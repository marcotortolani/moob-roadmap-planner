import { Suspense } from 'react'
import { PrintCalendarClient } from './print-calendar-client'

// Ruta fuera del route group (main): no hereda header, nav ni footer de la app.
// El middleware la protege igual que al resto (sólo /login y compañía son
// públicas). Server component: acá SÍ vale el route segment config.
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Calendario de Roadmap — Impresión',
}

export default function PrintCalendarPage() {
  return (
    <Suspense
      fallback={<p className="print-status">Preparando la vista de impresión…</p>}
    >
      <PrintCalendarClient />
    </Suspense>
  )
}
