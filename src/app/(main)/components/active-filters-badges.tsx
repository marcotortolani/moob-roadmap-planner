import { memo } from 'react'
import { X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { Status } from '@/lib/types'
import { STATUS_OPTIONS } from '@/lib/constants'
import type { FilterType } from '@/hooks/use-product-filtering'
import { getLanguageName } from '@/lib/languages'
import { COUNTRIES } from '@/lib/countries'

interface ActiveFiltersBadgesProps {
  searchTerm: string
  yearFilter: number | 'all'
  quarterFilter: number | 'all'
  statusFilter: Status | 'all'
  operatorFilter: string
  countryFilter: string
  languageFilter: string
  productTypeFilter: string
  productTypeName?: string
  activeFilterCount: number
  onRemoveFilter: (filter: FilterType) => void
  onClearAll: () => void
}

export const ActiveFiltersBadges = memo(function ActiveFiltersBadges({
  searchTerm,
  yearFilter,
  quarterFilter,
  statusFilter,
  operatorFilter,
  countryFilter,
  languageFilter,
  productTypeFilter,
  productTypeName,
  activeFilterCount,
  onRemoveFilter,
  onClearAll,
}: ActiveFiltersBadgesProps) {
  if (activeFilterCount === 0) return null

  // Helper function to get country name from code
  const getCountryName = (code: string) => {
    const country = COUNTRIES.find((c) => c.code === code)
    return country ? country.name : code
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">Filtros activos:</span>
      {searchTerm && (
        <Badge >
          Búsqueda: {searchTerm}
          <button
            onClick={() => onRemoveFilter('search')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de búsqueda"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {yearFilter !== 'all' && (
        <Badge >
          Año: {yearFilter}
          <button
            onClick={() => onRemoveFilter('year')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de año"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {quarterFilter !== 'all' && yearFilter !== 'all' && (
        <Badge >
          Quarter: Q{quarterFilter}
          <button
            onClick={() => onRemoveFilter('quarter')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de trimestre"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {statusFilter !== 'all' && (
        <Badge >
          Estado: {STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}
          <button
            onClick={() => onRemoveFilter('status')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de estado"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {operatorFilter !== 'all' && (
        <Badge >
          Operador: {operatorFilter}
          <button
            onClick={() => onRemoveFilter('operator')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de operador"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {countryFilter !== 'all' && (
        <Badge >
          País: {getCountryName(countryFilter)}
          <button
            onClick={() => onRemoveFilter('country')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de país"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {languageFilter !== 'all' && (
        <Badge >
          Idioma: {getLanguageName(languageFilter)}
          <button
            onClick={() => onRemoveFilter('language')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de idioma"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
      {productTypeFilter !== 'all' && (
        <Badge>
          Tipo: {productTypeName ?? productTypeFilter}
          <button
            onClick={() => onRemoveFilter('productType')}
            className="ml-1 p-0.5"
            aria-label="Quitar filtro de tipo de producto"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
    </div>
  )
})
