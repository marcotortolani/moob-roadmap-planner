'use client'

import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { AlertTriangle, Printer } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  buildPrintUrl,
  countMonthsInRange,
  getPresetRange,
  parseMonthKey,
  toMonthKey,
  validateRange,
  type CalendarExportConfig,
  type CalendarExportFilters,
  type ExportOrientation,
  type ExportRangePreset,
} from '@/lib/calendar-export'

interface CalendarExportModalProps {
  isOpen: boolean
  onClose: () => void
  /** Filtros activos de la vista, para la opción "respetar filtros". */
  filters: CalendarExportFilters
  /** Cantidad de filtros activos, sólo informativo. */
  activeFilterCount: number
}

const PRESETS: Array<{
  value: Exclude<ExportRangePreset, 'custom'>
  label: string
}> = [
  { value: 'current-month', label: 'Mes actual' },
  { value: 'last-3-months', label: 'Últimos 3 meses' },
  { value: 'last-6-months', label: 'Últimos 6 meses' },
  { value: 'current-year', label: 'Año actual' },
  { value: 'last-and-current-year', label: 'Año pasado + actual' },
]

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1).padStart(2, '0'),
  label: format(new Date(2000, i, 1), 'MMMM', { locale: es }),
}))

function buildYearOptions(reference: Date): string[] {
  const current = reference.getFullYear()
  const years: string[] = []
  for (let year = current - 3; year <= current + 2; year++) {
    years.push(String(year))
  }
  return years
}

function splitMonthKey(key: string): { year: string; month: string } {
  const parsed = parseMonthKey(key)
  if (!parsed) {
    const now = new Date()
    return {
      year: String(now.getFullYear()),
      month: String(now.getMonth() + 1).padStart(2, '0'),
    }
  }
  return {
    year: String(parsed.getFullYear()),
    month: String(parsed.getMonth() + 1).padStart(2, '0'),
  }
}

export function CalendarExportModal({
  isOpen,
  onClose,
  filters,
  activeFilterCount,
}: CalendarExportModalProps) {
  const today = useMemo(() => new Date(), [])
  const yearOptions = useMemo(() => buildYearOptions(today), [today])

  const [preset, setPreset] = useState<ExportRangePreset>('current-month')
  const [from, setFrom] = useState(() => toMonthKey(today))
  const [to, setTo] = useState(() => toMonthKey(today))

  const [useFilters, setUseFilters] = useState(true)
  const [includeHolidays, setIncludeHolidays] = useState(true)
  const [includeMilestones, setIncludeMilestones] = useState(true)
  const [orientation, setOrientation] =
    useState<ExportOrientation>('landscape')
  const [includeCover, setIncludeCover] = useState(true)

  const validation = validateRange(from, to)
  const monthCount = countMonthsInRange(from, to)

  const applyPreset = (value: Exclude<ExportRangePreset, 'custom'>) => {
    const range = getPresetRange(value, today)
    setPreset(value)
    setFrom(range.from)
    setTo(range.to)
  }

  const updateRangePart = (
    which: 'from' | 'to',
    part: 'year' | 'month',
    value: string,
  ) => {
    const current = which === 'from' ? from : to
    const { year, month } = splitMonthKey(current)
    const next =
      part === 'year' ? `${value}-${month}` : `${year}-${value.padStart(2, '0')}`
    setPreset('custom')
    if (which === 'from') setFrom(next)
    else setTo(next)
  }

  const handleGenerate = () => {
    if (!validation.valid) return
    const config: CalendarExportConfig = {
      from,
      to,
      orientation,
      cover: includeCover,
      holidays: includeHolidays,
      milestones: includeMilestones,
      useFilters,
      filters,
    }
    // Pestaña nueva: la config viaja en la URL, así que la página de impresión
    // es totalmente independiente de esta sesión de React.
    window.open(buildPrintUrl(config), '_blank', 'noopener,noreferrer')
    onClose()
  }

  const fromParts = splitMonthKey(from)
  const toParts = splitMonthKey(to)

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-headline">Exportar calendario a PDF</DialogTitle>
          <DialogDescription>
            Se abre una vista de impresión en una pestaña nueva. Desde el
            diálogo del navegador elegí &quot;Guardar como PDF&quot;.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-2">
          {/* Rango */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide">Rango</h3>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((item) => (
                <Button
                  key={item.value}
                  type="button"
                  size="sm"
                  variant={preset === item.value ? 'default' : 'outline'}
                  onClick={() => applyPreset(item.value)}
                >
                  {item.label}
                </Button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Desde</Label>
                <div className="flex gap-2">
                  <Select
                    value={fromParts.month}
                    onValueChange={(v) => updateRangePart('from', 'month', v)}
                  >
                    <SelectTrigger aria-label="Mes desde">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_OPTIONS.map((m) => (
                        <SelectItem key={m.value} value={m.value} className="capitalize">
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={fromParts.year}
                    onValueChange={(v) => updateRangePart('from', 'year', v)}
                  >
                    <SelectTrigger className="w-[6.5rem]" aria-label="Año desde">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Hasta</Label>
                <div className="flex gap-2">
                  <Select
                    value={toParts.month}
                    onValueChange={(v) => updateRangePart('to', 'month', v)}
                  >
                    <SelectTrigger aria-label="Mes hasta">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_OPTIONS.map((m) => (
                        <SelectItem key={m.value} value={m.value} className="capitalize">
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={toParts.year}
                    onValueChange={(v) => updateRangePart('to', 'year', v)}
                  >
                    <SelectTrigger className="w-[6.5rem]" aria-label="Año hasta">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {validation.valid ? (
              <p className="text-xs text-muted-foreground">
                {monthCount} {monthCount === 1 ? 'mes' : 'meses'} · una página por
                mes{includeCover ? ' + portada' : ''}.
              </p>
            ) : (
              <p
                className="text-xs text-destructive flex items-center gap-1.5"
                role="alert"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {validation.error}
              </p>
            )}
          </section>

          {/* Contenido */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide">
              Contenido
            </h3>

            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="export-use-filters" className="font-normal">
                Respetar filtros activos de la vista
                <span className="block text-xs text-muted-foreground">
                  {activeFilterCount > 0
                    ? `${activeFilterCount} ${activeFilterCount === 1 ? 'filtro activo' : 'filtros activos'}`
                    : 'No hay filtros activos: se incluye todo'}
                </span>
              </Label>
              <Switch
                id="export-use-filters"
                checked={useFilters}
                onCheckedChange={setUseFilters}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="export-holidays" className="font-normal">
                Incluir feriados
              </Label>
              <Switch
                id="export-holidays"
                checked={includeHolidays}
                onCheckedChange={setIncludeHolidays}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="export-milestones" className="font-normal">
                Incluir etapas (milestones)
              </Label>
              <Switch
                id="export-milestones"
                checked={includeMilestones}
                onCheckedChange={setIncludeMilestones}
              />
            </div>
          </section>

          {/* Formato */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide">Formato</h3>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                Orientación de la hoja (A4)
              </Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={orientation === 'landscape' ? 'default' : 'outline'}
                  onClick={() => setOrientation('landscape')}
                >
                  Apaisado
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={orientation === 'portrait' ? 'default' : 'outline'}
                  onClick={() => setOrientation('portrait')}
                >
                  Vertical
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="export-cover" className="font-normal">
                Incluir portada
                <span className="block text-xs text-muted-foreground">
                  Título, rango y fecha de generación
                </span>
              </Label>
              <Switch
                id="export-cover"
                checked={includeCover}
                onCheckedChange={setIncludeCover}
              />
            </div>
          </section>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleGenerate}
            disabled={!validation.valid}
          >
            <Printer className="h-4 w-4 mr-2" />
            Generar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
