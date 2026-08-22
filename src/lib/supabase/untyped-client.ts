'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from './client'

/**
 * Cliente Supabase sin los tipos generados.
 *
 * `database.types.ts` es todavía un placeholder escrito a mano (no salió de
 * `supabase gen types`), y le faltan las claves que espera supabase-js v2
 * (`Relationships`, `Views`, `Functions`), así que la inferencia de varias
 * tablas colapsa a `never` y cualquier insert/update tipado da error de
 * compilación. El código existente convive con esos errores; para el código
 * nuevo se usa este cliente sin genéricos, que devuelve filas laxas y se mapea
 * a mano con los mappers de `src/lib/data-mappers.ts`.
 *
 * Cuando se regeneren los tipos reales, basta con reemplazar los usos de
 * `createUntypedClient()` por `createClient()`.
 */
export function createUntypedClient(): SupabaseClient {
  return createClient() as unknown as SupabaseClient
}
