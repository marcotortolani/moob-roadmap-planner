'use client'

import { useState, useMemo, useEffect, useCallback } from 'react'
import {
  eachDayOfInterval,
  endOfMonth,
  startOfMonth,
  format,
  addMonths,
  subMonths,
  startOfWeek,
  endOfWeek,
} from 'date-fns'
import { es } from 'date-fns/locale'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ProductDetailModal } from './product-detail-modal'
import { HolidayManagementModal } from './holiday-management-modal'
import {
  CalendarHeader,
  CalendarGrid,
  CalendarDragOverlay,
  CalendarExportModal,
} from './calendar'
import {
  EMPTY_EXPORT_FILTERS,
  type CalendarExportFilters,
} from '@/lib/calendar-export'
import { useCalendarDrag } from '@/hooks/use-calendar-drag'
import { useHolidays } from '@/hooks/queries'
import { useAuth } from '@/context/auth-context'
import { useToast } from '@/hooks/use-toast'
import { usePermissionChecks } from '@/lib/rbac/hooks'
import type { Product, Holiday } from '@/lib/types'

interface ProductCalendarProps {
  products: Product[]
  /** Filtros activos de la vista, para el export a PDF. */
  exportFilters?: CalendarExportFilters
  /** Cantidad de filtros activos (informativo en el modal de export). */
  activeFilterCount?: number
}

export function ProductCalendar({
  products,
  exportFilters,
  activeFilterCount = 0,
}: ProductCalendarProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    null,
  )
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false)
  const [isExportModalOpen, setIsExportModalOpen] = useState(false)

  const { user } = useAuth()
  const { toast } = useToast()
  const { canEditProducts } = usePermissionChecks()

  // Fetch holidays using React Query
  const { data: holidays = [] } = useHolidays()

  // Configure DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Prevent accidental drags
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250, // Mobile long-press
        tolerance: 5,
      },
    }),
  )

  // Calculate days to display in calendar
  const daysInMonth = useMemo(() => {
    const monthStart = startOfMonth(currentMonth)
    const monthEnd = endOfMonth(currentMonth)
    const startDate = startOfWeek(monthStart, { locale: es, weekStartsOn: 1 })
    const endDate = endOfWeek(monthEnd, { locale: es, weekStartsOn: 1 })

    return eachDayOfInterval({ start: startDate, end: endDate })
  }, [currentMonth])

  // Month navigation handlers
  const nextMonth = useCallback(
    () => setCurrentMonth(addMonths(currentMonth, 1)),
    [currentMonth],
  )
  const prevMonth = useCallback(
    () => setCurrentMonth(subMonths(currentMonth, 1)),
    [currentMonth],
  )
  const goToToday = useCallback(() => setCurrentMonth(new Date()), [])

  // Callbacks for drag operations
  const handleDragSuccess = useCallback(
    (message: string) => {
      toast({
        title: 'Producto reprogramado',
        description: message,
      })
    },
    [toast],
  )

  const handleDragError = useCallback(
    (message: string) => {
      toast({
        title: 'Ubicación inválida',
        description: message,
        variant: 'destructive',
      })
    },
    [toast],
  )

  // Use custom drag hook
  const {
    dragState,
    previewDates,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
  } = useCalendarDrag({
    products,
    holidays,
    user,
    onSuccess: handleDragSuccess,
    onError: handleDragError,
  })

  // Handler for selecting product
  const handleSelectProduct = useCallback((product: Product) => {
    setSelectedProductId(product.id)
  }, [])

  // Derive the selected product from the current list so it stays fresh
  // after edits (avoids showing a stale copy).
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  )

  // Empty state
  if (products.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed shadow-sm p-4">
        <div className="flex flex-col items-center gap-1 text-center">
          <h3 className="text-2xl font-bold tracking-tight font-headline">
            No tienes productos
          </h3>
          <p className="text-sm text-muted-foreground">
            Crea un producto para verlo en el calendario.
          </p>
        </div>
      </div>
    )
  }

  return (
    <TooltipProvider>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={canEditProducts ? handleDragStart : undefined}
        onDragMove={canEditProducts ? handleDragMove : undefined}
        onDragEnd={canEditProducts ? handleDragEnd : undefined}
      >
        <div className="border-3 border-black shadow-neo-lg bg-white px-0 py-2 sm:p-4 flex flex-col w-full h-full">
          <CalendarHeader
            currentMonth={currentMonth}
            onPrevMonth={prevMonth}
            onNextMonth={nextMonth}
            onToday={goToToday}
            onManageHolidays={() => setIsHolidayModalOpen(true)}
            onExportPdf={() => setIsExportModalOpen(true)}
          />

          <CalendarGrid
            daysInMonth={daysInMonth}
            currentMonth={currentMonth}
            products={products}
            holidays={holidays}
            onSelectProduct={handleSelectProduct}
            dragState={dragState}
            previewDates={previewDates}
            canEditProducts={canEditProducts}
          />
        </div>

        <DragOverlay>
          <CalendarDragOverlay dragState={dragState} products={products} />
        </DragOverlay>
      </DndContext>

      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          isOpen={!!selectedProduct}
          onClose={() => setSelectedProductId(null)}
        />
      )}
      <HolidayManagementModal
        isOpen={isHolidayModalOpen}
        onClose={() => setIsHolidayModalOpen(false)}
      />
      <CalendarExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        filters={exportFilters ?? EMPTY_EXPORT_FILTERS}
        activeFilterCount={activeFilterCount}
      />
    </TooltipProvider>
  )
}
