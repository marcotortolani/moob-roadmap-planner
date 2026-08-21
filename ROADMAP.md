# Roadmap — Roadmap Planner App

Documento vivo de planificación. Se actualiza junto con `CHANGELOG.md` en cada release.
Última revisión: 2026-03-10 · Versión actual: v0.8.7

---

## Crítico — Hacer ya

### DB-01 · Ejecutar índices de performance en Supabase

- **Archivo:** `sql/schema/create-performance-indexes.sql`
- **Impacto:** -70% tiempo de query (estimado 700ms → ~200ms)
- **Acción:** Ejecutar en Supabase SQL Editor y verificar con `SELECT * FROM pg_indexes WHERE schemaname = 'public'`

### DB-02 · Ejecutar fix de seguridad en Supabase

- **Archivo:** `sql/fixes/fix-security-issues.sql`
- **Impacto:** Resuelve 28 warnings de performance + 2 advisories de seguridad en RLS
- **Acción:** Ejecutar en Supabase SQL Editor tras DB-01

### DB-03 · Aplicar RLS policies para operators y product_names

- **Archivo:** `sql/rls-operators-product-names.sql`
- **Contexto:** Las tablas `operators` y `product_names` no tienen RLS activo
- **Acción:** Ejecutar el SQL del archivo en Supabase SQL Editor

---

## Deuda Técnica

### DT-01 · Eliminar console.log en producción

- **Problema:** 20+ sentencias `console.log/error` con datos sensibles (auth, productos)
- **Solución:** Reemplazar por un logger condicional (`process.env.NODE_ENV === 'development'`) o eliminarlos
- **Archivos principales:** `src/context/auth-context.tsx`, rutas API de email, product history

### DT-02 · Arreglar errores de TypeScript suprimidos

- **Problema:** `next.config.ts` tiene `ignoreBuildErrors: true` — los errores de TS no bloquean el build
- **Errores conocidos:** parámetros de route handlers (Next.js 15 params como Promise), tipos de Framer Motion
- **Solución:** Arreglar los errores y setear `ignoreBuildErrors: false`

### DT-03 · Arreglar warnings de ESLint suprimidos

- **Problema:** `ignoreDuringBuilds: true` — ESLint no corre en build
- **Solución:** Correr `npm run lint`, arreglar los warnings y habilitarlo en build

### DT-04 · Completar el Repository Pattern (Fase 2)

- **Problema:** `src/data/repositories/repository.factory.ts` tiene 2 métodos marcados como `// TODO: Implement in Fase 2` (Supabase repos para products y holidays)
- **Contexto:** Actualmente React Query hooks van directo a Supabase sin pasar por el repo pattern
- **Decisión a tomar:** ¿Completar el patrón o eliminarlo y dejarlo explícito?

### DT-05 · Migración de datos de localStorage a Supabase (opcional)

- **Contexto:** La app aún soporta localStorage por backward compatibility
- **Archivo de guía:** `docs/database/DATA_MIGRATION_GUIDE.md`
- **Acción:** Evaluar si hay usuarios con datos en localStorage y ejecutar migración

---

## Bugs y Mejoras Puntuales

### BUG-01 · Modal de keyboard shortcuts sin implementar

- **Archivo:** `src/hooks/use-keyboard-shortcuts.ts` línea 54
- **Código:** `// TODO: Show toast or modal with shortcuts`
- **Fix:** Implementar el modal/toast que lista los atajos de teclado disponibles

### BUG-02 · Supabase generated types desactualizados

- **Problema:** Los tipos generados de Supabase no reflejan el esquema actual (tablas operators, product_names, etc.)
- **Fix:** Regenerar con `npx supabase gen types typescript --project-id <id> > src/lib/supabase/database.types.ts`

### BUG-03 · Testing checklist de operators/product_names sin verificar

- **Archivo:** `docs/sprints/IMPLEMENTATION-STATUS.md` — sección de Testing Checklist
- **Acción:** Ejecutar los casos de prueba manuales listados allí (duplicados, case-insensitive, espacios)

---

## Sprint 9 — Performance & Scalability: Data Layer Overhaul (v0.9.0)

> **Estado:** Planificado · Target: v0.9.0

### Contexto del problema

La app fetcha **todos** los productos en una sola request sin importar la vista activa ni los filtros aplicados. Con ~20 productos es aceptable, pero a 50-100 el payload crece con milestones/custom_urls embebidos, el cálculo de métricas en el frontend escala linealmente, y el calendario nunca libera datos de meses no visibles.

**Problemas concretos:**
- `fetchProducts()` no aplica `year`/`quarter` a la query DB (están en la interfaz pero nunca se usan)
- `useProductFiltering` llama `useProducts()` sin filtros → toda la filtración es client-side
- `ProductCalendar` recibe TODOS los productos sin filtrar desde el componente padre
- El dashboard calcula 12 métricas en JS con `useMemo()` sobre todos los productos
- No existe React Query Persist ni ningún mecanismo de cache en localStorage

### Área 1 — Server-side Filtering + React Query Persist

- Instalar `@tanstack/react-query-persist-client` y `@tanstack/query-sync-storage-persister`
- Crear `src/components/providers/query-provider.tsx` con `PersistQueryClientProvider`
  - Cache key: `roadmap-rq-cache-v1`, TTL: 24h, buster: `process.env.NEXT_PUBLIC_APP_VERSION`
- Agregar filtrado server-side por `year`/`quarter` en `fetchProducts()` via overlap check en Postgres:
  `start_date <= qEnd AND end_date >= qStart` — usa índice `idx_products_dates` existente
- Actualizar `useProductFiltering` para pasar `year`/`quarter` a `useProducts()`
  - Status/operator/country/language siguen client-side (dataset pequeño, sin loading state extra)
- **UX resultante:** Primera carga instantánea desde localStorage persist. Cambiar año → loading ~200ms y cacheo.

### Área 2 — Calendario con query propia y prefetch de meses adyacentes

- Agregar `fetchProductsByDateRange(start: Date, end: Date)` en `use-products.ts`
- Nuevo hook `useProductsByMonth(currentMonth: Date)`:
  - Range: días visibles del mes (incluyendo padding semanal con `startOfWeek`/`endOfWeek`)
  - `staleTime: 5min`, `gcTime: 30min` — mantiene meses navegados en cache
  - Prefetch automático del mes siguiente y anterior en `useEffect`
  - Query key: `['products', 'calendar', 'yyyy-MM', userId]`
- Actualizar `ProductCalendar`: usar `useProductsByMonth()` internamente, eliminar prop `products`
- Actualizar `src/app/(main)/page.tsx`: `<ProductCalendar>` ya no recibe prop `products`

### Área 3 — Dashboard con Postgres RPC

- **Nuevo SQL:** `sql/schema/create-dashboard-metrics-rpc.sql`
  - Función `get_dashboard_metrics(p_year INT DEFAULT NULL, p_quarter INT DEFAULT NULL) RETURNS JSONB`
  - Retorna en un objeto JSONB: `total`, `planned`, `in_progress`, `demo_ok`, `live`, `completion_rate`, `avg_duration_days`, `total_milestones`, `completed_milestones`, `milestone_completion_rate`, `by_status[]`, `by_country[]`, `by_operator[]`, `timeline_health{delayed, upcoming, on_time}`, `weekly_throughput[]`
  - `GRANT EXECUTE ON FUNCTION get_dashboard_metrics(INT, INT) TO authenticated`
  - **Nota:** usar `'DEMO_OK'` (no `'DEMO'`) para coincidir con `Status` enum del frontend
- **Nuevo hook:** `src/hooks/queries/use-dashboard-metrics-query.ts`
  - `useDashboardMetricsQuery(year?, quarter?)` via `supabase.rpc('get_dashboard_metrics', {...})`
  - `staleTime: 5min`, `gcTime: 15min`
- **Actualizar** `src/app/(main)/dashboard/page.tsx`:
  - Reemplazar `useProducts()` + `useDashboardMetrics()` por `useDashboardMetricsQuery(year, quarter)`
  - Eliminar `filteredProducts` useMemo (year/quarter filtrados en RPC)
  - KPI cards, timeline health y weekly throughput leen del objeto RPC directamente
  - Charts que requieren datos por producto siguen con `useProducts({ year, quarter })` + filtro client-side por search/language
- **Eliminar** `src/hooks/use-dashboard-metrics.ts` (reemplazado por RPC)

### Archivos a modificar/crear

| Archivo | Cambio |
|---------|--------|
| `package.json` | + persist-client + sync-storage-persister; bump a v0.9.0 |
| `src/components/providers/query-provider.tsx` | **NUEVO** — PersistQueryClientProvider |
| `src/app/layout.tsx` | Usar `QueryProvider` en lugar de `ReactQueryProvider` |
| `src/hooks/queries/use-products.ts` | + date range filter + `fetchProductsByDateRange` + `useProductsByMonth` |
| `src/hooks/use-product-filtering.ts` | Pasar `year`/`quarter` a `useProducts()` |
| `src/components/product-calendar.tsx` | Usar `useProductsByMonth()`, eliminar prop `products` |
| `src/app/(main)/page.tsx` | `<ProductCalendar>` sin prop products |
| `src/hooks/queries/use-dashboard-metrics-query.ts` | **NUEVO** — hook RPC |
| `src/app/(main)/dashboard/page.tsx` | Usar `useDashboardMetricsQuery`, simplificar filtrado |
| `src/hooks/use-dashboard-metrics.ts` | **ELIMINAR** |
| `sql/schema/create-dashboard-metrics-rpc.sql` | **NUEVO** — función Postgres |
| `CHANGELOG.md` + `package.json` | Bump version → v0.9.0 |

### Consideraciones post-sprint

- **Milestone loading en lista:** mejora futura con `count(*)` como subquery en lugar de traer todos los campos de cada milestone en la query de lista
- **Supabase Realtime:** evolución natural — cambios de un usuario visibles en otros sin recargar
- **Search server-side:** evaluar si dataset supera 500 productos (hoy innecesario)

---

## Mejoras Planificadas

### ~~FEAT-01~~ ✅ Infraestructura de tests (Vitest)

- **Completado:** Vitest v4 instalado, 60 tests pasando en 4 archivos (`business-days`, `types`, `data-mappers`, `rate-limit`)

### ~~FEAT-02~~ ✅ Rate limiting en API routes

- **Completado:** In-memory rate limiter (`src/lib/rate-limit.ts`) en login, change-password, invitaciones y emails

### ~~FEAT-03~~ ✅ Protección CSRF

- **Completado:** `src/lib/csrf.ts` — verificación Origin/Referer en todas las rutas de mutación sensibles

### ~~FEAT-05~~ ✅ Sanitización/validación de inputs

- **Completado:** Email regex, max lengths y validación estricta en todas las API routes

### FEAT-04 · Supabase Realtime (actualizaciones en vivo)

- **Descripción:** Cuando un usuario modifica un producto, otros usuarios conectados ven el cambio sin recargar
- **Implementación:** Supabase Realtime channels + `useEffect` subscription en React Query
- **Prioridad:** Baja (app es de uso interno con pocos usuarios simultáneos)

### FEAT-05 · Sanitización de inputs (XSS prevention)

- **Problema:** Los campos de texto libre (nombre de producto, URLs) no pasan por sanitización explícita
- **Contexto:** Zod valida tipos/longitud pero no escapa HTML
- **Solución:** Agregar `DOMPurify` o `sanitize-html` para campos que renderizan HTML

### FEAT-08 · Regenerar Supabase generated types

- **Problema:** `src/lib/supabase/database.types.ts` no refleja el esquema actual (tablas operators, product_names, audit_logs, etc.)
- **Fix:** `npx supabase gen types typescript --project-id <id> > src/lib/supabase/database.types.ts`

### FEAT-09 · Quitar `ignoreBuildErrors: true` en next.config.ts

- **Problema:** Los errores de TypeScript no bloquean el build (DT-02)
- **Alcance:** Resolver ~20 errores TS pre-existentes (params como Promise en route handlers, tipos Framer Motion)

### FEAT-06 · Export de roadmap a PDF / imagen

- **Descripción:** Permitir exportar la vista de lista o calendario como PDF o PNG para compartir
- **Herramientas:** `html2canvas` + `jsPDF` o `@react-pdf/renderer`

### FEAT-07 · Modo offline / PWA básico

- **Descripción:** Service worker para cachear la app y permitir lectura offline
- **Herramientas:** `next-pwa`

---

## Backlog (sin prioridad definida)

- Enviar mail cuando se crea un producto nuevo
- Vista Kanban como tercera opción de visualización
- Comentarios en productos (thread por producto)

---

## Completado recientemente

Ver `CHANGELOG.md` para el historial completo de versiones.

- **Sprint Seguridad/Calidad (2026-03-09):**
  - ✅ CSP headers + X-Frame-Options + X-Content-Type-Options + Referrer-Policy (middleware)
  - ✅ Audit logging — tabla `audit_logs` + `src/lib/audit-logger.ts`
  - ✅ Data mapper centralizado — `src/lib/data-mappers.ts`
  - ✅ Error boundaries Next.js App Router — `src/app/(main)/error.tsx` + `src/app/error.tsx`
  - ✅ Reenvío de invitaciones expiradas/revocadas — `POST /api/invitations/resend`
  - ✅ Infraestructura Vitest — 60 tests en 4 archivos
  - ✅ Rate limiting en-memory — login, passwords, invitaciones, emails
  - ✅ Protección CSRF — `src/lib/csrf.ts`
  - ✅ Validación/sanitización de inputs en API routes
- v0.7.0 — Performance indexes, pg_cron keep-alive, fix calendario y feriados
- v0.6.0 — Bulk operations, filtros guardados, exportación de datos
- v0.5.0 — Mejoras iterativas de UI/UX
- v0.4.0 — Rediseño Neobrutalism
- v0.3.0 — Notificaciones email, campos estandarizados
- v0.2.0 — Supabase Auth + PostgreSQL
- v0.1.0 — MVP con localStorage
