# Changelog

Todos los cambios notables de este proyecto están documentados aquí.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es/1.0.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

---

## [1.6.2] - 2026-09-02

### Changed

- **Proveedor de mailing: SendGrid → Resend** — SendGrid dejó de enviar mails ("Maximum credits exceeded") con la cuenta prácticamente sin uso en el mes. Se migró todo el envío (mailing por grupos/reglas, invitaciones, welcome, aviso de producto LIVE, recordatorios de etapa) a Resend, reutilizando la implementación que ya existía en `src/lib/resend/` de una migración anterior. Se eliminó la dependencia `@sendgrid/mail` y `src/lib/sendgrid/`. Requiere dominio propio verificado en Resend (se usó un subdominio, `roadmap-planner.tortolani.cc`, ya que el dominio de Vercel no permite verificar DNS para envío de mail).

### Fixed

- **Mail de "pedido de pase a producción" no incluía todas las URLs del producto** — Solo mandaba URL productiva, de contenido y de chatbot; faltaban la URL Demo Vercel y cualquier URL custom cargada en el producto (ej. repos, paneles). Ahora `ProductUrls` (`src/lib/mailing/templates.tsx`) itera las URLs custom del producto y suma la Demo Vercel.

---

## [1.6.1] - 2026-09-01

### Fixed

- **Vista Calendario: fila fantasma al inicio de meses que arrancan sábado o domingo** — Cuando el 1° del mes cae sábado o domingo (p. ej. noviembre 2026, que empieza domingo), la semana de relleno que arma la grilla (lunes a viernes previos) quedaba 100% compuesta por días del mes anterior; como el fin de semana no se muestra, se veía una fila entera sin ningún día del mes actual. `getMonthGridDays` (`src/lib/calendar-layout.ts`) ahora detecta ese caso y arranca directamente en el lunes siguiente. De paso, `product-calendar.tsx` dejó de duplicar el cálculo de días y pasó a usar esta función compartida (ya usada por `/print/calendar`), evitando que las dos vistas queden inconsistentes a futuro.

---

## [1.6.0] - 2026-09-01

### Added

- **Cambio de estado de etapa en línea (detalle del producto)** — El badge de estado de cada etapa en "Etapas" ahora es un select desplegable: se puede cambiar Programado/En Proceso/Completado con un clic, sin entrar a "Editar". Usa el mismo código de color que el estado del producto (gris/rojo/verde). Requiere permiso de edición de productos; el resto de los roles sigue viendo el badge de solo lectura.

---

## [1.5.3] - 2026-08-31

### Fixed

- **Fechas: filtros de consulta timezone-safe (cierre de la auditoría de fechas)** — Tras una revisión completa del manejo de fechas, se corrigieron los últimos puntos frágiles, todos de la misma clase (rango de query armado con `toISOString()` sobre columnas `timestamp` sin zona que guardan solo el día): invisibles en España (UTC+) pero rompían para usuarios en América (UTC-). `useHolidays(year)` filtra por strings `yyyy-MM-dd` (antes el 1/01 quedaba excluido en husos negativos). El cron `milestone-reminders` acota `start_date` por date-only. `product-history` usa `parseISO` en vez de `new Date`.

### Notes

- Ítem menor pendiente: `invitations.expires_at` es `timestamp` sin zona → desfase cosmético de horas en el "expira en X" (no de día); requeriría migrar la columna a `timestamptz`.

---

## [1.5.2] - 2026-08-31

### Fixed

- **El DatePicker perdía el valor de un campo (p.ej. "Fin Etapa" quedaba vacío)** — Usaba `useControllableState`, cuyo `isControlled = prop !== undefined` alternaba entre controlado y no-controlado según el valor; al re-renderizar (editar la otra fecha de la misma etapa) un campo podía vaciarse y pedir la fecha. El DatePicker pasó a ser **totalmente controlado** por sus props `value`/`onChange`.

---

## [1.5.1] - 2026-08-31

### Fixed

- **La fecha de producto/etapa se corría un día (timezone)** — Las fechas se guardaban con `toISOString()`, que aplica el offset de zona: en España (UTC+2) elegir el 1/09 se guardaba como 31/08 22:00 y se leía como 31/08 (un día antes). Ahora se serializan como date-only `yyyy-MM-dd` (helper `toDateOnly`), así la fecha elegida es exactamente la que se persiste y se lee, en cualquier zona. Aplica a `buildMilestoneRows`, `createProduct` y `updateProduct` (los feriados ya lo hacían).

### Notes

- Los productos/etapas guardados con el formato viejo se corrigen al re-editarlos y guardar (no se puede des-correr data existente sin saber la zona con que se escribió).

---

## [1.5.0] - 2026-08-31

### Added

- **Recordatorio de inicio de etapa por mail** — Cron diario (`/api/cron/milestone-reminders`, GitHub Action `milestone-reminders.yml` a las 11:00 UTC lun-vie) que **1 día hábil antes** del inicio de cada etapa envía un mail al **responsable** (si es usuario de la app) más el destino configurable vía reglas de mailing (nuevo evento `MILESTONE_REMINDER`, por defecto grupo "Producto", editable en Grupos de mailing). Migración `sql/migrations/006-milestone-reminder-event.sql` (evento en el CHECK + regla por defecto). Registra cada envío en `mail_log`.

### Fixed

- **Los endpoints `/api/cron` ya son alcanzables** — Se agregó `/api/cron` a las rutas públicas del middleware (se autentican con `Bearer CRON_SECRET`); de paso repara el keep-alive, que devolvía 401.

---

## [1.4.0] - 2026-08-31

### Added

- **Responsable por etapa (milestones)** — Cada etapa puede tener un responsable opcional: usuario de la app o texto libre para externos, con el mismo picker que el checklist; se muestra en el detalle del producto. Migración `sql/migrations/005-milestone-responsible.sql` (columnas `responsible_id`/`responsible_name` + la RPC `replace_product_children` inserta el responsable, retrocompatible).

---

## [1.3.0] - 2026-08-31

### Changed

- **Calendario: se ocultan los "baches" sin actividad** — Un producto con etapas cargadas solo pinta bloques los días cubiertos por alguna etapa; el tiempo en proceso pero sin tarea activa ya no aparece, así se ve únicamente lo que se está trabajando. Productos sin etapas: rango completo (fallback). Nuevo `isProductActiveOnDay`; los bordes de card (first/last) se recalculan por tramo contiguo.

---

## [1.2.0] - 2026-08-31

### Added

- **Calendario: la etapa activa por día en cada bloque** — Cada bloque de producto muestra la(s) etapa(s) activa(s) ese día (`▸ nombre`) en todos los días de su rango, no solo el de inicio, soportando etapas en paralelo. Nueva `findMilestonesForDay` (rango con `isWithinInterval`).

### Changed

- **Terminología: "Checklist" y "Etapas"** — El checklist de tareas (antes "Etapas") pasa a llamarse "Checklist"; los hitos con fechas (antes "Hitos Clave") pasan a "Etapas", resolviendo la redundancia conceptual. Solo cambian etiquetas visibles (no tablas/enums/código), aplicado de forma consistente en detalle, formularios, calendario, dashboard, charts, administración de tipos y mailing.

---

## [1.1.0] - 2026-08-31

### Added

- **Campo "Cliente" y campos opcionales en productos** — `operator`, `country` e idioma pasan a ser opcionales al cargar un producto (hay casos que arrancan sin operador definido); nuevo campo "Cliente" (texto libre, opcional, pensado sobre todo para productos genéricos). Migración `sql/migrations/004-product-client.sql` (columna `client` nullable). Los selects de país/idioma y el combobox de operador ganan opción "Sin especificar".

### Changed

- **`database.types.ts` regenerado desde Supabase (DB-08)** — Se reemplazó el placeholder manual por los tipos reales (`supabase gen types`), con todas las tablas nuevas + la RPC + `client`. El typecheck bajó de 133 a 75 errores. El wrapper `untyped-client.ts` queda en uso hasta un cleanup posterior que retire los casts.

---

## [1.0.3] - 2026-08-31

### Fixed

- **Crear/editar un producto fallaba al guardar hitos y etapas** — `replaceProductChildren` hacía `const rpc = supabase.rpc` y lo invocaba desprendido del cliente, perdiendo el binding de `this`; supabase-js hace `this.rest.rpc(...)` → `TypeError: Cannot read properties of undefined (reading 'rest')`, y ni milestones ni etapas se guardaban. Fix: `supabase.rpc.bind(supabase)`.

---

## [1.0.2] - 2026-08-22

### Fixed

- **Checkbox sin marcar invisible en el checklist** — El `Checkbox` usaba `outline-2 outline-border` (color claro del tema), casi invisible sobre las cards; no se entendía que las etapas pendientes eran clickeables. Ahora `border-2 border-black bg-white` (patrón neobrutalista): sin marcar = cuadrito blanco con borde negro. Mejora todos los checkboxes de la app.

---

## [1.0.1] - 2026-08-22

### Security

- **Alineación de RLS con el RBAC (DB-01/02, cierre de la auditoría de seguridad)** — El DELETE directo se restringió a ADMIN en `milestones`, `custom_urls`, `holidays`, `operators`, `product_names` y `product_stages` (antes ADMIN+USER, contra el RBAC); el borrado legítimo de hijos pasa por la RPC SECURITY DEFINER, así que la edición de productos no se ve afectada. En `product_stages` solo se restringió el DELETE (el UPDATE queda ADMIN+USER para el toggle de completada). Script `sql/fixes/fase2b-rls-alignment.sql`.

### Fixed

- **Accesibilidad y textos** — `aria-label` en botones icon-only (filtros guardados, editar/eliminar feriado), locale `es` en el `aria-label` del calendario, texto del toast del avatar, y año dinámico en el footer de auth.

---

## [1.0.0] - 2026-08-22

### Added

- **Instructivo de uso (`Instructivo-Roadmap-Planner.pdf`) — Fase 5 del plan de mejoras, cierre de la v1.0** — Guía de 9 páginas en español para usuarios internos: ingreso y roles, crear productos por tipo, checklist de etapas y seguimiento, vistas y filtros, export a Excel/CSV y calendario a PDF, mails automáticos por grupos, y administración (tipos, mailing, usuarios). Cada sección está pensada como capítulo del futuro video. Todos los textos de botones y menús están verificados contra la UI real. Fuente en `docs/guia-uso/instructivo.md` (local); PDF generado con Chrome headless.

### Notes

- Con esta versión queda implementado el plan completo de `PLAN-MEJORAS-2026.md` (Fases 1-5).
- Pendientes operativos para activar todo en producción: aplicar `sql/migrations/001..003` en Supabase, verificar env vars de SendGrid en Vercel (`SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, `SENDGRID_REPLY_TO`) y cargar miembros en los grupos de mailing desde la UI de ADMIN.

---

## [0.13.0] - 2026-08-22

### Added

- **Export del calendario a PDF — Fase 4 del plan de mejoras v1.0** — Botón "Exportar PDF" en el header de la vista calendario que abre un modal de configuración (`calendar-export-modal.tsx`): 5 presets de rango (mes actual, últimos 3/6 meses, año actual, año pasado + actual) y rango custom mes/año con tope de 36 meses; toggles de respetar filtros activos, feriados, hitos y portada; orientación apaisado/vertical.
- **Ruta de impresión `/print/calendar`** — Server component fuera del route group `(main)` (sin header de la app) que renderiza portada opcional + una grilla mensual por página y dispara `window.print()` al terminar de cargar (el PDF se guarda desde el diálogo nativo del navegador). Config completa por query params; una URL inválida cae al mes actual en vez de romper. Siempre renderiza en tema claro, con `print-color-adjust: exact` para preservar colores de cards y feriados, y `@page size` dinámico según la orientación elegida. Sin dependencias nuevas (nada de jsPDF/html2canvas).
- **`src/lib/calendar-layout.ts`** — Extracción pura (sin cambio de conducta) de la lógica de solapamiento y armado de grilla que compartían la vista interactiva y la de impresión; el calendario con drag & drop queda intacto.
- **`src/lib/calendar-export.ts`** — Presets, generación de meses del rango, validación (máx. 36 meses), serialización de config y filtros; 47 tests nuevos (188 en total).

### Notes

- En Chrome, activar **"Gráficos de fondo"** en el diálogo de impresión para que salgan los colores de las cards.
- Hallazgo documentado (pre-existente, sin cambios): la vista calendario en pantalla recibe los productos **sin filtrar** — los filtros de la barra solo afectan a la vista lista. El toggle "respetar filtros" del export sí los aplica, por lo que el PDF puede diferir de lo que muestra el calendario en pantalla.

---

## [0.12.0] - 2026-08-22

### Added

- **Mailing por grupos y eventos — Fase 3 del plan de mejoras v1.0** — Nuevo modelo de datos (`sql/migrations/003-mailing.sql`): `mail_groups`, `mail_group_members` (usuarios de la app o mails externos), `mail_rules` (evento → grupo, activable y opcionalmente acotada a un tipo de producto) y `mail_log` (auditoría). Seed de los grupos de sistema Producto / Comercial / IT, sin miembros, con sus tres reglas por defecto.
- **Motor de reglas** (`src/lib/mailing/resolve-recipients.ts`) — Lógica pura, sin I/O: matching de reglas (una regla sin `product_type_id` aplica a todos los tipos), resolución de miembros a destinatarios y dedup case-insensitive por email. 30 tests nuevos (141 en total).
- **Endpoint `POST /api/emails/notify-event`** — Punto único de envío para `STAGE_COMPLETED`, `ALL_STAGES_COMPLETED` y `READY_FOR_PRODUCTION`. Valida sesión, rol ADMIN/USER, origen (CSRF) y rate limit (`mailEvent`: 60/h por usuario); **relee producto y etapas de la base con el service role** y verifica el evento contra el estado real antes de mandar nada. Sin reglas o sin miembros es un no-op silencioso (`{ sent: 0, skipped: true }`). Cada envío deja fila en `mail_log`.
- **Templates SendGrid por evento** (`src/lib/mailing/templates.tsx`, `send-event-email.tsx`) — Reutilizan `EmailLayout`; texto en español; sin ids internos, tokens ni enlaces que requieran login (los grupos pueden tener miembros externos).
- **Disparadores** — `useToggleProductStage` notifica `STAGE_COMPLETED` al completar una etapa (nunca al desmarcar) y `ALL_STAGES_COMPLETED` una sola vez, en la transición a checklist completo. Fire-and-forget: un fallo de mail nunca revierte la mutación.
- **Botón "Solicitar pase a PROD"** (`request-production-button.tsx`) en la sección "Etapas" del detalle del producto (ADMIN/USER): mini-diálogo con comentario opcional y toast con el resultado real (enviado a N, sin destinatarios, o error).
- **Administración de mailing (solo ADMIN)** — Modal `mail-groups-admin-modal.tsx` (barra de herramientas y ToolsSheet mobile) con tres pestañas: grupos y miembros, reglas con switch de activación, e historial de los últimos 50 envíos.

### Notes

- El proveedor activo de mail es **SendGrid** (`SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, `SENDGRID_REPLY_TO`); de `src/lib/resend/` solo se reutiliza `EmailLayout`.
- El flujo de `PRODUCT_LIVE` (`send-product-live`) queda **sin cambios**; el evento existe en el enum para poder rutearlo por reglas más adelante.
- Migraciones 001, 002 y 003 pendientes de aplicar en Supabase.

---

## [0.11.0] - 2026-08-22

### Added

- **UI de tipos de producto — Fase 2 del plan de mejoras v1.0** — El formulario de producto incorpora selector de tipo (`use-product-types`): al crear, elegir tipo precarga el checklist desde las plantillas (`stage_templates`), editable antes de guardar; al editar, el tipo puede cambiarse sin pisar el checklist existente. Los campos de URL se muestran condicionados por el `url_fields` del tipo (productos legacy sin tipo ven todos, como antes).
- **Editor de checklist de etapas** — Sección nueva en el form (`product-stages-section.tsx`): agregar, renombrar, eliminar y reordenar etapas, con responsable por etapa (usuario de la app vía combobox `useAppUsers`, o texto libre para externos).
- **Checklist en el detalle + progreso en cards** — Sección "Etapas" en el modal de detalle (`product-stages-checklist.tsx`) con checkbox por etapa, quién/cuándo la completó, y prompt de confirmación para pasar el producto a `DEMO_OK` al completar la última. Barra de progreso compacta ("X de N etapas") en `product-card.tsx`. Marcar/desmarcar usa mutación optimista con rollback (`useToggleProductStage`).
- **Administración de tipos (solo ADMIN)** — Modal `product-types-admin-modal.tsx` (accesible desde la barra de herramientas y el ToolsSheet mobile): CRUD de tipos, campos de URL activables y plantilla de etapas. Los tipos de sistema no se pueden borrar (deshabilitado en UI y bloqueado por RLS).
- **Filtro "Tipo"** en la home: desktop inline, sheet mobile y badge dismissible, igual que los filtros existentes.
- **Reemplazo atómico de etapas** — `sql/migrations/002-replace-product-children-stages.sql` extiende la RPC `replace_product_children` con `p_stages` (4to parámetro, default `NULL`, retrocompatible con el código deployado): el checklist se reemplaza en la misma transacción que milestones y custom URLs, preservando el avance (`completed`/`completed_at`/`completed_by_id`) de las etapas que persisten vía snapshot por id. Mantiene el chequeo ADMIN/USER del SECURITY DEFINER y los REVOKE a `anon`.
- Lógica pura de etapas en `src/lib/stages.ts` (`getStageProgress`, `templateToStageForm`, `buildStageRows`, etc.) con 20 tests (111 en total).

### Notes

- El código nuevo de datos usa `src/lib/supabase/untyped-client.ts` (cliente sin genéricos): los tipos manuales de `database.types.ts` colapsan la inferencia de supabase-js a `never` (origen de parte de los 133 errores baseline de typecheck). Revertir cuando se regeneren los tipos desde Supabase.
- Migraciones 001 y 002 pendientes de aplicar en Supabase (las aplica el orquestador/humano vía psql).

---

## [0.10.0] - 2026-08-22

### Added

- **Tipos de producto (`product_types`) — Fase 1 del plan de mejoras v1.0 (`PLAN-MEJORAS-2026.md`)** — La app deja de asumir que todo producto es un portal de contenido. Un tipo de producto define qué campos de URL aplican (`url_fields`) y su plantilla de etapas. Seed de dos tipos de sistema: "Portal de contenido" (comportamiento histórico, 9 etapas) y "Genérico / a medida" (checklist libre). Migración: `sql/migrations/001-product-types-and-stages.sql` (idempotente, transaccional, con RLS e índices).
- **Checklist de etapas (`product_stages` + `stage_templates`)** — Nuevo modelo de avance operativo por producto, separado de `milestones` (que sigue siendo la planificación con fechas del calendario). Cada etapa tiene orden, responsable (usuario de la app o texto libre para externos), estado de completada con quién y cuándo. Backfill: todos los productos existentes reciben las 9 etapas del portal. Tipos TS + schemas Zod (`ProductType`, `StageTemplate`, `ProductStage`) y mappers DB↔app con tests (+31 tests, 91 en total).
- **RLS de las tablas nuevas** — `product_stages` con el criterio de `milestones` (escritura ADMIN/USER); `product_types` y `stage_templates` solo-ADMIN. Los tipos de sistema no pueden borrarse ni siendo ADMIN.

### Removed

- **Campo "URL de test de WordPress" (`wpContentTestUrl`)** — Eliminado de tipos, schema Zod, formulario, detalle, historial, export y mappers. La columna `wp_content_test_url` permanece en la DB (marcada `@deprecated`) hasta el drop físico en una migración posterior.

### Notes

- La UI de tipos y checklist llega en la Fase 2; en esta versión `product.stages` y `productType` aún no se consultan desde `use-products.ts`.

---

## [0.9.4] - 2026-08-21

### Fixed

- **Correctitud y UX (Fase 2a de la auditoría integral, `SITE-AUDIT-REPORT.md`)** — Timezones en feriados e invitaciones, off-by-one del cálculo de días hábiles, estados de error de carga visibles (antes un fallo de la query se veía como "No tienes productos"), bulk delete/estado con `Promise.allSettled` y feedback de resultado parcial, formulario de perfil que se auto-vaciaba al cargar, DatePicker, `ViewSwitcher`, y selects controlados por RHF. Saneo anti-inyección de fórmulas en el export CSV/XLSX.

---

## [0.9.3] - 2026-08-21

### Fixed

- **Integridad de datos (Fase 1 de la auditoría integral)** — El reemplazo de milestones/URLs de un producto pasa a ser atómico vía la RPC `replace_product_children` (antes un fallo del insert dejaba el producto sin hijos reportando éxito). Rollbacks optimistas de React Query sobre las query keys reales (antes escribían en una key que no existía y no revertían). `retry: 0` en mutaciones (evita productos duplicados). El cálculo de días hábiles usa los feriados reales de Supabase. Editar un feriado ya no lo borra antes de recrearlo. Unificación del módulo `errors` (que rompía el upload de avatar).

---

## [0.9.2] - 2026-08-21

### Security

- **Cierre de tres escaladas a ADMIN (Fase 0 de la auditoría de seguridad, `SITE-AUDIT-REPORT.md`)** — (1) el rol de signup ya no se confía del metadata del cliente (el trigger `handle_new_user` fuerza `USER`); (2) `REVOKE UPDATE(role)` en `users` para `authenticated`/`anon` (RLS no es a nivel de columna); (3) tokens de invitación hasheados (SHA-256) y lectura de `invitations` restringida a `authenticated`+ADMIN. Hardening de endpoints: `getUser()` en handlers, re-autenticación en el cambio de contraseña, CSRF/rate limit/validación Zod, y el email masivo (`send-product-live`) con chequeo de rol y datos releídos de la base. Scripts `sql/schema/enable-rls.sql` y `sql/fixes/fix-phase0-security.sql`.

---

## [0.9.1] - 2026-08-21

### Fixed

- **Deadlock de auth tras horas de inactividad — causa raíz resuelta (`src/context/auth-context.tsx`)** — Auditoría completa (`AUTH-AUDIT-REPORT.md`) identificó que el callback de `onAuthStateChange` hacía `await` de queries a Supabase (`fetchUserData`) **dentro del propio callback**, mientras el SDK retiene su lock interno (`navigator.locks`) para leer el token. Cuando el access token expiraba tras horas de pestaña inactiva y el SDK disparaba `TOKEN_REFRESHED` o `INITIAL_SESSION`, el callback quedaba colgado y todas las queries de React Query se bloqueaban indefinidamente. Este era el motivo de la recurrencia del bug pese a seis intentos de fix previos (v0.8.1 → v0.9.0): los parches anteriores atacaban los síntomas, no la causa. El callback ahora es síncrono y solo despacha vía `setTimeout(0)`; toda la lógica async vive en `handleAuthEvent`, fuera del lock, con un contador de secuencia para descartar eventos viejos.
- **`signOut()` fantasma ante error transitorio de RLS (`src/context/auth-context.tsx`)** — `fetchUserData` cerraba la sesión ante `PGRST116` (0 filas en `public.users`) tras agotar reintentos, sin distinguir "usuario eliminado" de "RLS filtró la fila por token expirado en pleno refresh". Ahora degrada al perfil derivado del JWT y nunca destruye una sesión válida desde ese camino.
- **Safety timeout dejaba la app en estado muerto e irrecuperable (`src/context/auth-context.tsx`)** — El timeout de 8s forzaba `loading=false` sin resolver `user`, dejando `user=null` con cookies de sesión válidas: queries deshabilitadas, sin skeleton, sin redirect. Ahora intenta una recuperación directa (`getSession()`) antes de rendirse — invariante: nunca `loading=false && user=null` con sesión válida.
- **`TOKEN_REFRESHED` re-consultaba la DB e invalidaba todo React Query (`src/context/auth-context.tsx`)** — Un refresh de token no cambia perfil ni datos; el branch ahora es no-op.
- **Query duplicada de `fetchUserData` en cada login (`src/context/auth-context.tsx`)** — `login()` y el evento `SIGNED_IN` consultaban `public.users` por separado. Deduplicado por `auth_user_id`; `login()` ahora confía en el evento `SIGNED_IN` (incluido el chequeo de rol `BLOCKED`).
- **Middleware redirigía `/api/*` a `/login` (HTML) en vez de `401` (`src/middleware.ts`)** — Con sesión expirada, los `fetch()` del cliente a rutas de API recibían HTML y fallaban con `Unexpected token '<'` al parsear JSON. Ahora responde `401` JSON en `/api/*` sin sesión.
- **`Vary: *` pisaba el header `Vary` de Next.js (`src/middleware.ts`)** — Podía eliminar la distinción entre payloads RSC y HTML bajo ciertas capas de caching. Removido (el `no-store` ya cumple el objetivo anti-caché).
- **`useOperators` sin gate de auth (`src/hooks/queries/use-operators.ts`)** — A diferencia de `useProducts`/`useHolidays`, podía dispararse antes de que la sesión estuviera restaurada, cacheando una lista vacía por RLS. Agregado `enabled: !authLoading && !!user` y `user?.id` en la query key.
- **`resetPassword` sin fallback si falta `NEXT_PUBLIC_APP_URL` (`src/context/auth-context.tsx`)** — Agregado fallback a `window.location.origin`.

### Verified

- **Signing keys de Supabase (H-07)** — Confirmado vía API de gestión que la key activa es **ES256/P-256** (asimétrica); la HS256 legacy quedó `previously_used`. `getClaims()` en el middleware valida el JWT localmente, sin llamada de red por request.
- **`NEXT_PUBLIC_APP_URL` en Vercel (H-11)** — Correcto y consistente en Development/Preview/Production, coincide con el alias de producción.

### Changed

- **`AUTH-GUIDE.md` movido a `docs/architecture/AUTH-GUIDE-external-reference.md`** — Pertenecía a otro proyecto (Workmap360, Zustand, rutas distintas); quedaba en la raíz como riesgo de que se usara como guía de este repo. Reemplazado como referencia del flujo real por `docs/architecture/auth-flow.md`.

---

## [0.9.0] - 2026-03-17

### Changed

- **Migración de auth: patrones de v2 (Supabase + Next.js template oficial)** — Reescritura de la capa de autenticación para resolver de raíz los problemas de sesión/cookies que se habían parcheado incrementalmente desde v0.8.1 hasta v0.8.7. Los cambios eliminan 4 causas raíz identificadas:

  **1. `getUser()` → `getClaims()` en middleware (`src/middleware.ts`):**
  `getUser()` hacía un roundtrip al DB en cada request (~100-300ms). `getClaims()` lee el JWT localmente sin network calls, eliminando la latencia y fragilidad del middleware.

  **2. Cookie overrides eliminados (`src/middleware.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`):**
  Las opciones explícitas (`httpOnly: false`, `secure: true`, `sameSite: 'lax'`) sobreescribían los defaults correctos de `@supabase/ssr` y causaban problemas cross-browser (especialmente Chrome en Vercel). Ahora se pasan las `options` directo sin modificar.

  **3. Singleton browser client eliminado (`src/lib/supabase/client.ts`):**
  `getSupabaseClient()` (singleton con SSR guard y auth options explícitas) reemplazado por `createClient()` simple. `createBrowserClient` de `@supabase/ssr` maneja deduplicación internamente.

  **4. AuthContext simplificado (`src/context/auth-context.tsx`):**
  Eliminados los band-aids que compensaban los problemas 1-3:
  - localStorage cache (`rp-cached-user`, `getCachedUser`, `setCachedUser`)
  - Visibility change handler (disparaba `getSession()` innecesarios al volver al tab)
  - Safety timeout de 10s (compensaba auth que nunca resolvía)
  - `hasInitialized` ref guard (compensaba doble inicialización)
  - Retry-on-null-session con cached user (compensaba `getUser()` failing)

  **Mantenidos:** Retry logic para trigger latency (problema real de Supabase), BLOCKED user check, cross-tab sync, `isUpdatingPassword` ref, todos los métodos de auth.

- **`@supabase/supabase-js` bump 2.98.0 → 2.99.2** — Requerido para `getClaims()` API (disponible desde v2.99.0).

- **`getSupabaseClient()` → `createClient()` en 7 archivos consumers** — Renombrado consistente del import del browser client en hooks, pages y repositories.

- **`src/lib/supabase/storage.ts` corregido** — Import stale `{ supabase }` reemplazado por getter `createClient()` con `this.supabase` pattern.

---

## [0.8.7] - 2026-03-10

### Fixed

- **Auth resiliente con localStorage cache — fix definitivo para Chrome/Vercel (`src/context/auth-context.tsx`)** — La causa raíz del skeleton/"0 de 0 productos" tras reload en Vercel era que `createBrowserClient` depende de `document.cookie` para leer la sesión, y Chrome no expone correctamente las cookies auth al JavaScript tras reload (Firefox y Safari limpio sí funcionan). Implementado patrón de caché en localStorage (confirmado en proyecto de referencia Workmap360/AUTH-GUIDE.md): el usuario se persiste en `rp-cached-user` y se restaura instantáneamente en el `useState` initializer, eliminando la dependencia de cookies para la hidratación. `onAuthStateChange('INITIAL_SESSION')` reemplaza el `initAuth()` manual y valida/actualiza el cache en background.

- **Cookie options explícitas para Chrome (`src/lib/supabase/client.ts`, `src/middleware.ts`, `src/lib/supabase/server.ts`)** — Agregado `secure: true`, `sameSite: 'lax'`, `httpOnly: false`, `path: '/'` en los tres puntos donde se crean/setean cookies de Supabase (browser client, middleware, server client). Chrome puede silenciosamente ignorar cookies sin el flag `secure` en orígenes HTTPS. La consistencia entre server y client previene que el middleware setee atributos distintos a los que `createBrowserClient` espera.

- **Cross-tab logout sync (`src/context/auth-context.tsx`)** — Listener de `StorageEvent` detecta cuando otra pestaña hace logout (elimina `rp-cached-user`) y redirige a `/login` automáticamente.

- **Fallback logout con delay (`src/components/header.tsx`)** — El botón "Cerrar Sesión" fallback (visible cuando `user=null && !loading`) ahora espera 2 segundos antes de aparecer, evitando flash innecesario cuando el cached user se restaura instantáneamente.

---

## [0.8.6] - 2026-03-10

### Fixed

- **Auth rota en Vercel: `user=null` tras page load (`src/context/auth-context.tsx`)** — `getUser()` (introducido en v0.8.4) rompía la inicialización en producción: `createBrowserClient` no encontraba la sesión en cookies por diferencias de atributos (`Secure`, `SameSite`) entre HTTPS Vercel y localhost, devolviendo `null` sin hacer ningún request de red. Revertido a `getSession()` que lee la sesión ya refrescada por el middleware desde cookies del browser. Los hangs previos de `getSession()` (pre-v0.8.2) estaban causados por race conditions en token refresh — corregidos en v0.8.2 con el patrón `getAll/setAll`. La validación JWT de seguridad se mantiene en el middleware (server-side `getUser()` en cada request).
- **Opciones auth explícitas en browser client (`src/lib/supabase/client.ts`)** — `createBrowserClient` ahora declara explícitamente `autoRefreshToken: true`, `persistSession: true`, `detectSessionInUrl: true` para evitar variaciones por versión en Vercel prod.

---

## [0.8.5] - 2026-03-10

### Fixed

- **`TOKEN_REFRESHED` con sign-out verdadero (`src/context/auth-context.tsx`)** — Cuando `fetchUserData` fallaba y `getSession()` confirmaba que la sesión estaba realmente expirada, `invalidateQueries()` se ejecutaba en el bloque `finally` antes del `return`, disparando queries con token inválido. Corregido con flag `signedOut` que evita `invalidateQueries()` solo cuando ocurre un sign-out real.
- **CSRF + rate limiting en endpoints de admin** — Agregado check de origen (`isSameOrigin`) y rate limiting a los endpoints que faltaban:
  - `POST /api/invitations/revoke` — CSRF check + 30 revocaciones/hora por admin
  - `POST /api/invitations/delete` — CSRF check + 30 eliminaciones/hora por admin
  - `POST /api/users/delete` — rate limiting de 10 eliminaciones/hora por admin
  - `POST /api/profile/update` — CSRF check + validación de longitud de nombre (1-200 chars)
- **Nuevos presets en `RATE_LIMITS` (`src/lib/rate-limit.ts`)** — Agregados `invitationRevoke`, `invitationDelete`, `userDelete`.

---

## [0.8.4] - 2026-03-10

### Fixed

- **Skeleton infinito — fix definitivo (dos bugs independientes)**

  **Bug 1 — `getSession()` cuelga en producción (`src/context/auth-context.tsx`):**
  `initAuth()` usaba `getSession()` que lee cookies locales y cuelga intermitentemente en Vercel (cold starts, edge network). Reemplazado por `getUser()` que valida el token server-side y siempre resuelve. Sin `router.push('/login')` en fallo — el middleware es la autoridad de enrutamiento (el patrón `getUser` + `router.push` causaba el loop de v0.8.2).

  **Bug 2 — React Query v5: query desactivada = `isPending: true` eterno (`src/hooks/queries/use-products.ts`):**
  React Query v5 devuelve `isPending: true` para queries con `enabled: false`. Cuando `user` es `null`, la query se desactiva pero `isPending` permanece `true`, causando skeleton infinito. `useProducts` ahora envuelve `useQuery` y expone `isPending` personalizado: `authLoading || query.isLoading`. `isLoading` solo es `true` cuando la query está activamente fetching — nunca cuando está desactivada.

---

## [0.8.2] - 2026-03-10

### Fixed

- **Skeleton infinito post-inactividad (fix definitivo en servidor)** — Corregidos dos bugs encadenados en la capa de servidor que persistían tras los fixes del cliente en v0.8.1.

  **Bug 1 — Middleware cookie handler (causa raíz):** El patrón `set/remove` recreaba el objeto `response` en cada llamada al manejar un token refresh, descartando los cookies chunkeados previos. Cuando Supabase rota el access token (TTL: 1h) escribe múltiples cookies en base64; solo el último sobrevivía. El browser recibía la sesión truncada → `getCurrentUser()` fallaba con "Auth session missing!" en servidor → `setUser(null)` silencioso en cliente. Corregido con el patrón `getAll/setAll` (Supabase SSR v0.5+) que escribe todos los cookies de una vez sobre el mismo objeto `response` (`src/middleware.ts`, `src/lib/supabase/server.ts`).

  **Bug 2 — `initAuth()` sin fallback a login:** Cuando el server action `getCurrentUser()` devolvía error, `initAuth()` hacía `setUser(null)` sin redirigir a `/login`, dejando al usuario en la página protegida con skeleton eterno. Reemplazado por `supabase.auth.getUser()` del browser client (maneja refresh automático) con redirect explícito a `/login` en caso de fallo (`src/context/auth-context.tsx`).

---

## [0.8.1] - 2026-03-10

### Fixed

- **Skeleton infinito post-inactividad (bug de producción)** — Tras horas de inactividad, la app quedaba congelada en estado de carga infinita sin hacer ninguna petición de red. El problema eran tres fallos compuestos del lado del cliente:

  - **RC1:** El `networkMode: 'online'` por defecto de React Query pausaba silenciosamente todas las queries cuando `navigator.onLine` era brevemente `false` al despertar el dispositivo. El evento `online` del navegador a veces nunca se dispara tras un sueño largo → queries pausadas indefinidamente. Corregido con `networkMode: 'always'` en los defaults del QueryClient (`src/lib/react-query/client.ts`).

  - **RC2:** `invalidateQueries()` en el handler de `TOKEN_REFRESHED` solo se ejecutaba si `fetchUserData` tenía éxito. Un error transitorio de DB dejaba la caché de React Query vacía sin trigger para refetch. Corregido moviendo `invalidateQueries()` a un bloque `finally` para que siempre se ejecute mientras la sesión sea válida (`src/context/auth-context.tsx`).

  - **RC3:** `handleVisibilityChange` era un no-op cuando la sesión era válida pero el token no había expirado (y por tanto `TOKEN_REFRESHED` nunca se disparaba). Corregido llamando a `invalidateQueries()` tras confirmar sesión válida al recuperar foco del tab (`src/context/auth-context.tsx`).

  - **RC4 (defensivo):** Añadido `refetchOnWindowFocus: 'always'` en `useProducts` para garantizar un refetch en background al recuperar foco independientemente del staleTime (`src/hooks/queries/use-products.ts`).

---

## [0.8.0] - 2026-03-09

### Added

- **Reenvío de invitaciones expiradas/revocadas** — Nuevo endpoint `POST /api/invitations/resend` que regenera el token, resetea la expiración a 7 días, actualiza el status a PENDING y reenvía el email via SendGrid. Registra evento en `audit_logs` con `metadata.resent = true`.
- **Eliminación de invitaciones** — Nuevo endpoint `POST /api/invitations/delete` y opción "Eliminar" en el dropdown de acciones para todos los estados de invitación, con AlertDialog de confirmación.
- **Feedback de email en reenvío** — Si el email falla al enviarse, el toast informa explícitamente en lugar de mostrar éxito silencioso.

### Fixed

- **Columna "Enviada" no se actualizaba al reenviar** — Ahora se deriva de `expires_at - 7 días` en lugar de `created_at`, reflejando la fecha del último envío.
- **Columna "Expira" calculaba mal la fecha tras reenvío** — Ahora usa `expires_at` directamente en lugar de `created_at + 7 días`.

---

## [0.7.1] - 2026-03-09

### Fixed

- **Race condition en TOKEN_REFRESHED (skeleton infinito)** — Al dejar el tab abierto 1+ horas, el access token expiraba y al volver el handler `TOKEN_REFRESHED` llamaba a `getCurrentUser()` (server action) que competía con la propagación de cookies, devolviendo `null` y seteando `user = null`. Esto deshabilitaba React Query mostrando skeleton para siempre. Corregido reemplazando el server action por `fetchUserData(session.user)` que usa el cliente Supabase del browser con el token recién refrescado y ya tiene retry logic incorporado.
- **Botón de logout inaccesible con `user = null`** — Cuando la race condition ocurría, el menú de usuario (incluido logout) quedaba oculto por el guard `{user && ...}`. Se agregó un botón fallback "Cerrar Sesión" visible siempre que `!user && !loading`.

---

## [0.7.0] - 2026-03-07

- Optimizaciones de performance en base de datos (9 índices)
- Migración de keep-alive a pg_cron con cliente admin
- Corrección de seguridad y advisories de Supabase (RLS, índices)
- Optimización de Google Fonts con next/font (mejora LCP)
- Fixes: calendario, feriados, comentarios en modal, selector de mes

## [0.6.0] - Sprint 7: Features Avanzados

- Operaciones en bulk (selección múltiple)
- Filtros guardados
- Exportación de datos
- Mejoras de responsive

## [0.5.0] - Sprints 1-4: Mejoras iterativas

- Mejoras de UI/UX en múltiples componentes
- Correcciones de estilos y comportamiento

## [0.4.0] - Rediseño Neobrutalism

- Nuevo sistema de diseño visual (neobrutalism)
- Header y componentes rediseñados con nueva librería

## [0.3.0] - Notificaciones y campos estandarizados

- Integración de email con SendGrid
- Estandarización de campos: operador, idioma, nombre de producto
- Historial de cambios en productos
- Mejoras de filtros y toasts

## [0.2.0] - Integración con Supabase

- Autenticación real con Supabase Auth
- Base de datos PostgreSQL via Prisma
- Triggers y RLS policies
- Retry logic para signup (manejo de latencia en triggers)

## [0.1.0] - MVP inicial

- CRUD completo de productos
- Vista de lista (agrupada por año/trimestre) y vista de calendario
- Filtrado y ordenamiento avanzado (búsqueda, estado, operador, país, idioma, año, trimestre)
- Dashboard con gráficos de distribución (Recharts)
- Gestión de feriados
- Autenticación mock con localStorage
- Persistencia en localStorage
