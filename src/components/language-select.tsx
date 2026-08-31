'use client'

import { ENABLED_LANGUAGES } from '@/lib/languages'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface LanguageSelectProps {
  value: string
  onChange: (value: string) => void
}

// Radix Select no admite value="" en un <SelectItem>; usamos un centinela para
// la opción "Sin especificar" y lo mapeamos a '' en el onChange.
const NONE_VALUE = '__none__'

export function LanguageSelect({ value, onChange }: LanguageSelectProps) {
  return (
    <Select
      value={value || undefined}
      onValueChange={(val) => onChange(val === NONE_VALUE ? '' : val)}
    >
      <SelectTrigger className="border-2 border-black shadow-[4px_4px_0px_0px_#000000] hover:shadow-[2px_2px_0px_0px_#000000] transition-all">
        <SelectValue placeholder="Seleccionar idioma..." />
      </SelectTrigger>
      <SelectContent className="border-2 border-black shadow-[4px_4px_0px_0px_#000000]">
        <SelectItem value={NONE_VALUE}>Sin especificar</SelectItem>
        {ENABLED_LANGUAGES.map((lang) => (
          <SelectItem key={lang.code} value={lang.code}>
            {lang.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
