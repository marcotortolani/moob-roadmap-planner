# Auditoría de Autenticación y Carga de Sesión — Roadmap Planner

> **Fecha:** 2026-08-21
> **Versión auditada:** v0.9.0 (`6d9f577`) + cambios sin commitear en el working tree
> **Stack:** Next.js 15.5.9 (App Router) · React 19 · `@supabase/ssr` 0.9.0 · `@supabase/supabase-js` 2.99.2 · TanStack Query 5.90
> **Propósito:** documento de hallazgos e instrucciones de resolución para ser ejecutado por otro agente (Opus/Sonnet). **No se aplicó ninguna corrección de código en esta auditoría.**
>
> [!NOTE]
> **Estado de implementación (2026-08-21):** Fases 1, 2 y 3 (higiene P2 de código) ejecutadas.
> H-01 a H-06, H-08, H-10, H-11 y H-13 resueltos en código. H-07 verificado vía API de gestión de
> Supabase: la signing key activa es **ES256/P-256** (asimétrica), la HS256 legacy quedó
> `previously_used` — `getClaims()` en el middleware valida el JWT localmente sin red, como
> documentaba el comentario original. H-11 verificado en Vercel (`NEXT_PUBLIC_APP_URL` correcto en
> los tres entornos, coincide con el alias de producción). H-09 y H-12 quedan deliberadamente fuera
> de esta ronda (decisión de producto / release posterior tras validar en prod), según indica el
> propio plan de la sección 6. Ver `docs/architecture/auth-flow.md` para el flujo resultante.

---

## 1. Resumen ejecutivo

El síntoma reportado — *"los usuarios se loguean bien, pero tras varias horas con la pestaña abierta (o al cerrar y reabrir el navegador) la visualización del sitio falla"* — tiene una causa raíz identificable y dos causas agravantes, todas en `src/context/auth-context.tsx`:

1. **Causa raíz (H-01):** el callback de `onAuthStateChange` ejecuta `await` de queries a Supabase (`fetchUserData`) **dentro del propio callback**. La documentación oficial de Supabase advierte explícitamente que esto produce **deadlock**: el callback se ejecuta mientras el cliente de auth retiene un lock interno (`navigator.locks`), y cualquier query `.from()` necesita adquirir ese mismo lock para leer la sesión. Cuando el token expira tras ~1 hora de inactividad y el SDK dispara `TOKEN_REFRESHED` (al volver el foco) o `INITIAL_SESSION` (al reabrir la pestaña), el callback queda colgado, el lock nunca se libera, y **todas las queries posteriores de React Query quedan bloqueadas indefinidamente** → skeletons infinitos / página rota.

2. **Agravante 1 (H-02):** si una query a `public.users` se ejecuta con el access token expirado (antes de completarse el refresh), RLS devuelve 0 filas → error `PGRST116` → tras 4 reintentos (~4 s) el código hace **`signOut()` forzado** con el mensaje "Usuario eliminado del sistema". Un fallo transitorio destruye una sesión válida.

3. **Agravante 2 (H-03):** el *safety timeout* de 8 s "resuelve" el cuelgue poniendo `loading = false`, pero deja `user = null` con cookies de sesión válidas. Como todas las queries de datos tienen `enabled: !!user`, el resultado es una página renderizada **sin datos y sin redirección ni recuperación posible** — exactamente "la visualización falla".

El historial de commits (`v0.8.1` → `v0.9.0`, seis intentos de fix de "skeleton infinito post-inactividad") muestra que los parches anteriores (safety timeout, `networkMode: 'always'`, `refetchOnWindowFocus: 'always'`, override de `isPending`) atacaron los **síntomas** del deadlock, no el deadlock en sí. Ese es el motivo de la recurrencia.

La sección 6 contiene el plan de ejecución completo, ordenado por prioridad, con el código objetivo para cada fix.

---

## 2. Alcance y archivos auditados

Flujo completo de autenticación, restauración de sesión, middleware, y la cadena auth → React Query → render:

| Área | Archivos |
| --- | --- |
| Contexto de auth | `src/context/auth-context.tsx` |
| Middleware / protección de rutas | `src/middleware.ts` |
| Clientes Supabase | `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts` |
| React Query | `src/lib/react-query/client.ts`, `src/lib/react-query/provider.tsx` |
| Hooks de datos | `src/hooks/queries/use-products.ts`, `use-holidays.ts`, `use-operators.ts`, `src/hooks/use-product-filtering.ts` |
| Layouts / render | `src/app/layout.tsx`, `src/app/(main)/layout.tsx`, `src/app/(main)/page.tsx` |
| Configuración | `next.config.ts`, `package.json` |
| Documentación | `AUTH-GUIDE.md` (⚠️ ver H-10) |

---

## 3. Arquitectura actual (cómo funciona hoy)

- **Cliente browser** (`createBrowserClient` de `@supabase/ssr`): persiste la sesión en **cookies** (no localStorage), con singleton interno, PKCE y auto-refresh por defecto. Compartida con el middleware vía cookies `sb-*`.
- **Middleware** (`src/middleware.ts`): usa `supabase.auth.getClaims()` para validar sesión en cada request, redirige a `/login` si no hay claims, y agrega headers de no-cache + CSP.
- **AuthProvider** (`src/context/auth-context.tsx`): un único listener `onAuthStateChange` maneja `INITIAL_SESSION`, `SIGNED_IN`, `SIGNED_OUT` y `TOKEN_REFRESHED`. En cada evento con sesión ejecuta `fetchUserData()` (query a `public.users` con retry por latencia del trigger `handle_new_user`).
- **Hooks de datos**: `useProducts`/`useHolidays` esperan a que auth resuelva (`enabled: !authLoading && !!user`) y llevan `user?.id` en la query key. `useOperators` **no** tiene ese gate (inconsistencia, ver H-13).
- **Ciclo de vida del token Supabase**: access token JWT expira a la hora (default); el refresh token rota en cada refresh. En pestañas en background, Chrome/Safari **throttlean los timers**, por lo que el auto-refresh no corre y el token expira siempre que la pestaña pasa horas inactiva. La recuperación ocurre recién al volver el foco (`visibilitychange`) o al recargar.

Este último punto es clave: **la expiración tras horas de inactividad es el escenario normal y esperado**, no una anomalía. El sistema debe sobrevivirlo; hoy no lo hace.

---

## 4. Reconstrucción del incidente reportado

### Escenario A — pestaña abierta durante horas, el usuario vuelve

1. El access token expiró hace horas (timers throttleados en background).
2. Al volver el foco, el SDK de Supabase detecta la expiración y ejecuta el refresh bajo su lock interno (`navigator.locks`, adquirido en `_acquireLock`).
3. Con el refresh completado, el SDK emite `TOKEN_REFRESHED` y **espera (`await`) los callbacks suscritos sin liberar el lock**.
4. El callback en `auth-context.tsx:148-158` hace `await fetchUserData(session.user)` → `supabase.from('users')...` → internamente necesita `getSession()` → intenta adquirir **el mismo lock** → **deadlock**.
5. En paralelo, React Query dispara `refetchOnWindowFocus` en products/holidays → cada `queryFn` también necesita el token → también se bloquean en el lock.
6. Resultado visible: skeletons que no terminan nunca o vistas vacías. Ningún request llega a Supabase (coincide con lo observado históricamente en DevTools).

### Escenario B — cerrar y reabrir el navegador (o tab discard de Chrome)

1. Recarga completa → `AuthProvider` monta → el SDK ejecuta `initialize()`/`_recoverAndRefresh` bajo lock; como el token está expirado, además hace el refresh.
2. Emite `INITIAL_SESSION` **bajo ese mismo lock** → el callback (`auth-context.tsx:116-135`) hace `await fetchUserData(...)` → mismo deadlock del escenario A.
3. A los 8 s, el safety timeout (`auth-context.tsx:106-111`) fuerza `loading = false`, pero `setUser` nunca corrió → `user = null`.
4. `useProducts` queda `enabled: false` para siempre; `isPending` (override de v0.8.4) devuelve `false` → la página renderiza "vacía" sin skeleton, sin datos y sin redirect (el middleware ve cookies válidas, así que no manda a `/login`).
5. Resultado visible: "la visualización del sitio en general falla".

### Escenario C — variante con signOut fantasma

1. En cualquiera de los escenarios anteriores, si la query de `fetchUserData` sí llega a ejecutarse pero con un token todavía expirado/inválido, RLS sobre `public.users` devuelve **0 filas** → `PGRST116`.
2. Los 4 reintentos (300/600/1200/2000 ms) se agotan antes de que el refresh termine.
3. `auth-context.tsx:91-94` ejecuta `supabase.auth.signOut()` → el usuario pierde una sesión válida y ve el error "Usuario eliminado del sistema…".

Los tres escenarios comparten el mismo origen estructural: **trabajo asíncrono contra Supabase dentro del callback de `onAuthStateChange`**.

---

## 5. Hallazgos detallados

Severidades: **P0** = causa directa del incidente; **P1** = defecto real que contribuye o causará incidentes; **P2** = mejora/higiene.

### H-01 (P0) — `await` de queries Supabase dentro de `onAuthStateChange` (deadlock)

- **Archivo:** `src/context/auth-context.tsx:115-159`
- **Evidencia:** los cuatro branches del callback (`INITIAL_SESSION`, `SIGNED_IN`, `TOKEN_REFRESHED`) hacen `await fetchUserData(session.user)`, que ejecuta `supabase.from('users').select(...)`.
- **Por qué es un bug:** la referencia oficial de supabase-js para `onAuthStateChange` advierte: *"Avoid using async functions as callbacks"* y *"A callback can easily create a dead-lock by using `await` on a call to another method of the Supabase library"* — recomienda despachar con `setTimeout(() => {...}, 0)`. El callback se ejecuta mientras el cliente retiene el lock de auth; `postgrest` necesita ese lock para obtener el access token.
- **Impacto:** cuelgue total de datos tras refresh de token o inicialización con token expirado. Es la causa raíz de los escenarios A y B.
- **Resolución:** ver Fase 1, paso 1 del plan (sección 6).

### H-02 (P0) — `signOut()` forzado ante `PGRST116` transitorio

- **Archivo:** `src/context/auth-context.tsx:91-94`
- **Evidencia:** tras agotar reintentos por `PGRST116`, se ejecuta `await supabase.auth.signOut()` y se lanza "Usuario eliminado del sistema…".
- **Por qué es un bug:** `PGRST116` (0 filas) no distingue entre "el usuario no existe" y "RLS filtró la fila porque `auth.uid()` es null/expirado en este instante". Con token expirado mid-refresh, red lenta al despertar el equipo, o latencia del trigger mayor a ~4 s, se destruye una sesión legítima.
- **Impacto:** deslogueos aleatorios reportables como "el sitio falla"; escenario C.
- **Resolución:** nunca cerrar sesión desde este camino por un resultado vacío. Ver Fase 1, paso 2.

### H-03 (P0) — Safety timeout deja la app en estado muerto e irrecuperable

- **Archivo:** `src/context/auth-context.tsx:104-111` (+ `src/hooks/queries/use-products.ts:135,148`)
- **Evidencia:** a los 8 s fuerza `loading = false` sin resolver `user`. Con `user = null` y cookies válidas: queries deshabilitadas (`enabled: !!user`), sin skeleton (override de `isPending`), sin redirect (el middleware ve sesión).
- **Impacto:** convierte el deadlock de H-01 en una página vacía silenciosa en vez de un cuelgue visible. No hay ningún camino de recuperación salvo un hard reload manual (y a veces ni eso, por el escenario B).
- **Resolución:** el timeout debe ser un mecanismo de **recuperación**, no de rendición. Ver Fase 1, paso 3.

### H-04 (P1) — `TOKEN_REFRESHED` hace query a DB + `invalidateQueries()` global

- **Archivo:** `src/context/auth-context.tsx:148-158`
- **Evidencia:** en cada refresh (~cada 50-55 min de uso activo) se re-consulta `public.users` y se invalidan **todas** las queries de React Query.
- **Por qué es un bug:** un refresh de token no cambia el perfil ni los datos; el `setUser(userData)` con un objeto nuevo además re-renderiza todo el árbol bajo el Provider. Es carga innecesaria, un vector más del deadlock H-01, y contradice la regla ya documentada en la memoria del proyecto ("invalidate alone triggers refetch" — acá ni siquiera hace falta invalidar).
- **Resolución:** en `TOKEN_REFRESHED` no hacer nada salvo, como máximo, actualizar la referencia de sesión. Ver Fase 2, paso 4.

### H-05 (P1) — `fetchUserData` duplicado y sin dedupe en `SIGNED_IN`

- **Archivos:** `src/context/auth-context.tsx:137-143` y `179-210`
- **Evidencia:** `login()` llama `fetchUserData` manualmente **y** el evento `SIGNED_IN` que dispara `signInWithPassword` vuelve a llamarlo. Además, la docs de Supabase indica que `SIGNED_IN` puede re-emitirse en cada cambio de foco de pestaña; no hay guard por `user.id` ya cargado.
- **Impacto:** queries redundantes a `public.users` en cada login y potencialmente en cada focus; más presión sobre el camino H-01.
- **Resolución:** deduplicar por `session.user.id` contra el usuario ya cargado. Ver Fase 2, paso 5.

### H-06 (P1) — El middleware redirige requests `/api/*` a `/login` (HTML) en vez de responder 401

- **Archivo:** `src/middleware.ts:44-46`
- **Evidencia:** el matcher incluye `/api/*`; sin sesión, cualquier API no listada en `publicApiRoutes` recibe un `307` a `/login`. Los `fetch()` del cliente siguen el redirect y reciben HTML → `response.json()` lanza `Unexpected token '<'`.
- **Impacto:** cuando la sesión expira, llamadas como `/api/profile/update` o `/api/emails/*` fallan con errores crípticos de parseo en vez de un 401 manejable. Contribuye a la sensación de "todo se rompe" post-expiración.
- **Resolución:** responder `401 JSON` para paths `/api/*`. Ver Fase 2, paso 6.

### H-07 (P1) — Supuesto no verificado sobre `getClaims()` ("zero network calls")

- **Archivo:** `src/middleware.ts:26-28`
- **Evidencia:** el comentario asume validación local del JWT. Eso **solo es cierto si el proyecto Supabase usa signing keys asimétricas** (RS256/ES256 con JWKS). Con el JWT secret legacy (HS256), `getClaims()` llama al servidor de Auth en cada request de middleware (equivalente a `getUser()`), agregando latencia por navegación — justo lo que la migración v0.9.0 quería evitar.
- **Impacto:** performance (latencia por request) y una premisa de diseño incorrecta si no se migró la key. Nota: `getClaims()`/`getSession()` internos **sí** refrescan un token expirado y `setAll` propaga las cookies nuevas, así que el refresh server-side funciona; esto es solo sobre el costo por request.
- **Resolución:** verificar en el dashboard de Supabase (Settings → API → JWT Keys) que el proyecto esté migrado a **asymmetric signing keys**; si no, migrar. Documentar el resultado en el comentario. Ver Fase 2, paso 7.

### H-08 (P1) — `Vary: *` pisa el header `Vary` de Next.js (RSC vs HTML)

- **Archivo:** `src/middleware.ts:74`
- **Evidencia:** Next.js usa `Vary: RSC, Next-Router-State-Tree, Next-Router-Prefetch` para distinguir payloads RSC de HTML en la misma URL. Sobrescribirlo con `*` elimina esa distinción. Hoy lo salva el `no-store` global, pero si cualquier capa (extensión, proxy corporativo, futuro cambio de headers) cachea igual, el browser puede recibir **texto RSC crudo renderizado como página** — un modo de fallo conocido y compatible con "la visualización falla".
- **Resolución:** eliminar el set de `Vary` (dejar el de Next) — `no-store` ya cumple el objetivo anti-caché. Ver Fase 2, paso 8.

### H-09 (P2) — Usuario `BLOCKED` conserva la sesión hasta el próximo login

- **Archivos:** `src/middleware.ts:56-58`, `src/context/auth-context.tsx:120-124,192-195`
- **Evidencia:** el chequeo de `BLOCKED` solo ocurre en `INITIAL_SESSION` y en `login()`. Un usuario bloqueado con pestaña abierta sigue operando (RLS mediante) hasta recargar.
- **Resolución sugerida:** agregar un **Custom Access Token Hook** en Supabase que inyecte `role` como claim; el middleware puede entonces bloquear por claims sin query a DB. Alternativa mínima: revalidar rol en el servidor en las mutaciones sensibles (ya parcialmente cubierto por RLS). Prioridad baja; decisión de producto.

### H-10 (P2) — `AUTH-GUIDE.md` pertenece a otro proyecto

- **Archivo:** `AUTH-GUIDE.md` (raíz, sin commitear)
- **Evidencia:** el documento dice "Workmap360 MVP", referencia Zustand, `useUserStore`, rutas `/auth/login`, `/dashboard/{role}`, versiones viejas (`@supabase/ssr ^0.6.1`) — nada de eso existe en este codebase.
- **Impacto:** riesgo real de que un agente o desarrollador futuro "corrija" este proyecto siguiendo patrones de otro (p. ej. reintroducir `getUser()` en middleware o un store Zustand).
- **Resolución:** moverlo a `docs/` con una nota de que es material de referencia externo, o eliminarlo. No usarlo como guía de este repo.

### H-11 (P2) — `resetPasswordForEmail` depende de `NEXT_PUBLIC_APP_URL`

- **Archivo:** `src/context/auth-context.tsx:330-332`
- **Evidencia:** el `redirectTo` se construye interpolando `process.env.NEXT_PUBLIC_APP_URL` + `/reset-password`. Si la variable falta en Vercel, el mail apunta a `undefined/reset-password`.
- **Resolución:** verificación de entorno (checklist de deploy) + fallback a `window.location.origin`.

### H-12 (P2) — Parches defensivos acumulados que ocultan la causa raíz

- **Archivos:** `src/lib/react-query/client.ts` (`networkMode: 'always'`), `src/hooks/queries/use-products.ts:136-139` (`refetchOnWindowFocus: 'always'`), override de `isPending`, safety timeout.
- **Evidencia:** cada uno tiene un comentario "RC1…RC4 FIX" apuntando al mismo incidente.
- **Impacto:** `networkMode: 'always'` desactiva el manejo offline de React Query para todo; `refetchOnWindowFocus: 'always'` ignora `staleTime` en products. No son incorrectos hoy, pero son deuda.
- **Resolución:** tras validar los fixes P0 en producción, reevaluar: volver `networkMode` a `'online'` y `refetchOnWindowFocus` a `true` (respetando `staleTime`). Hacerlo **en un release separado y posterior**, nunca junto con los P0.

### H-13 (P2) — `useOperators` no espera la inicialización de auth

- **Archivo:** `src/hooks/queries/use-operators.ts:11-21`
- **Evidencia:** a diferencia de `useProducts`/`useHolidays`, no tiene `enabled: !authLoading && !!user` ni `user?.id` en la key. Puede dispararse antes de que la sesión esté restaurada → RLS devuelve lista vacía → se cachea vacía por el `staleTime` default (5 min).
- **Resolución:** aplicar el mismo gate que en los otros hooks.

---

## 6. Plan de ejecución para el agente implementador

> **Reglas generales:**
>
> - Ejecutar en el orden indicado. La Fase 1 es un release propio (los tres cambios juntos, son interdependientes). Fases 2 y 3 pueden ser releases posteriores.
> - No tocar los parches defensivos (H-12) en la Fase 1: primero se corrige la causa, después se desarma el andamiaje.
> - Correr `npm run typecheck` y `npm run build` tras cada fase; hay tests en `src/lib/__tests__/` (`vitest`).

### Fase 1 — Correcciones P0 (`auth-context.tsx`)

#### Paso 1 (H-01): sacar todo el trabajo async del callback de `onAuthStateChange`

Patrón objetivo — el callback solo despacha; el procesamiento corre fuera del lock:

```tsx
useEffect(() => {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    // ⚠️ REGLA CRÍTICA: nada de `await` ni llamadas a supabase.* acá dentro.
    // El SDK ejecuta este callback reteniendo su lock interno; cualquier
    // query dentro del callback deadlockea todo el cliente (docs oficiales
    // de onAuthStateChange). setTimeout(0) difiere fuera del lock.
    setTimeout(() => {
      void handleAuthEvent(event, session)
    }, 0)
  })
  // ... (storage listener y cleanup igual que hoy)
}, [router])
```

Donde `handleAuthEvent` es una función async (definida con `useCallback` o dentro del effect) que contiene la lógica actual de los branches. Consideraciones:

- Mantener un `useRef` con un contador o `AbortController` para descartar resultados de eventos viejos si llegan dos eventos seguidos (p. ej. `INITIAL_SESSION` seguido de `TOKEN_REFRESHED`): solo el último evento debe poder hacer `setUser`.
- `setLoading(false)` debe ejecutarse en el `finally` del procesamiento de `INITIAL_SESSION` (no dentro del callback), para que el skeleton cubra hasta tener resultado real.
- El branch `SIGNED_OUT` puede seguir siendo síncrono (clear + push), no consulta Supabase.

#### Paso 2 (H-02): eliminar el `signOut()` por `PGRST116`

En `fetchUserData`, tras agotar los reintentos:

```tsx
if (error.code === 'PGRST116' || error.message?.includes('0 rows')) {
  // 0 filas puede ser RLS con token expirado/en refresh, no solo "usuario borrado".
  // NUNCA destruir la sesión desde acá: degradar al perfil del JWT y seguir.
  console.warn('[auth] users row not found after retries; using JWT fallback profile')
  return transformUser(supabaseUser)
}
```

Si se quiere conservar la detección de "usuario realmente eliminado", hacerlo **server-side**: un endpoint (p. ej. `GET /api/auth/verify-user`) que use `createAdminSupabaseClient()` para consultar `public.users` sin RLS y devuelva `{ exists: boolean }`; solo si `exists === false` con respuesta 200 confirmada, ejecutar el signOut. Un fallo de red del endpoint **no** debe desloguear.

#### Paso 3 (H-03): convertir el safety timeout en recuperación real

Reemplazar el timeout actual por uno que intente resolver la sesión directamente (fuera del listener ya no habrá deadlock, pero conviene mantener la red de seguridad):

```tsx
const safetyTimeout = setTimeout(async () => {
  if (!loadingRef.current) return // ya resuelto (usar un ref espejo de `loading`)
  console.warn('[auth] auth init timed out; attempting direct session recovery')
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) {
      setUser(transformUser(session.user)) // perfil mínimo desde el JWT
      void handleAuthEvent('SIGNED_IN', session) // intenta el perfil completo detrás
    } else {
      router.replace('/login')
    }
  } catch {
    router.replace('/login')
  } finally {
    setLoading(false)
  }
}, 8000)
```

Invariante a garantizar: **nunca** puede quedar el estado `loading === false && user === null` con cookies de sesión válidas. O hay usuario (aunque sea el fallback del JWT), o hay redirect a `/login`.

#### Validación de Fase 1

Además del plan de pruebas de la sección 7: buscar en el archivo final que no quede **ningún** `await supabase.` ni `await fetchUserData` léxicamente dentro del callback pasado a `onAuthStateChange`.

### Fase 2 — Correcciones P1

#### Paso 4 (H-04): `TOKEN_REFRESHED` no-op

En `handleAuthEvent`, el branch `TOKEN_REFRESHED` no debe consultar `public.users` ni llamar `invalidateQueries()`. El token nuevo lo usan automáticamente las próximas queries. Si se quiere refrescar datos al volver de inactividad, eso ya lo cubre `refetchOnWindowFocus`.

#### Paso 5 (H-05): dedupe de `SIGNED_IN` y de `login()`

- Mantener un `useRef<string | null>` con el `auth_user_id` del usuario cargado. En `SIGNED_IN`/`INITIAL_SESSION`: si `session.user.id` coincide y ya hay `user` en estado, saltear `fetchUserData`.
- En `login()`: quitar la llamada manual a `fetchUserData` y dejar que el evento `SIGNED_IN` haga el trabajo, **o** conservarla y confiar en el dedupe del listener. Elegir una sola vía. El chequeo de `BLOCKED` debe quedar en la vía que sobreviva.

#### Paso 6 (H-06): 401 JSON para APIs en el middleware

```ts
if (!session && !isPublicRoute && !isPublicApiRoute) {
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return NextResponse.redirect(new URL('/login', request.url))
}
```

Opcional: en el cliente, un wrapper de fetch que ante 401 dispare `logout()` limpio.

#### Paso 7 (H-07): verificar signing keys asimétricas

Tarea manual/de verificación (no de código): en el dashboard de Supabase → Project Settings → API → *JWT Keys*, confirmar migración a claves asimétricas (ECC P-256 o RSA). Si el proyecto sigue con el legacy JWT secret (HS256), migrar siguiendo la guía oficial de "JWT Signing Keys" — sin esto, `getClaims()` en middleware hace una llamada de red por navegación. Actualizar el comentario de `src/middleware.ts:26` con lo verificado.

#### Paso 8 (H-08): quitar `Vary: *`

Eliminar la línea `supabaseResponse.headers.set('Vary', '*')` y su comentario. No reemplazar por otro valor: Next.js gestiona su propio `Vary` para RSC.

### Fase 3 — Higiene P2 (release posterior)

1. **H-13:** agregar `enabled: !authLoading && !!user` y `user?.id` en la key de `useOperators` (mismo patrón que `useProducts`).
2. **H-10:** mover `AUTH-GUIDE.md` a `docs/` como referencia externa o eliminarlo; en su lugar, documentar el flujo real de este repo (puede derivarse de este reporte).
3. **H-11:** verificar `NEXT_PUBLIC_APP_URL` en los tres entornos de Vercel; agregar fallback `window.location.origin` en `resetPassword`.
4. **H-12:** con los P0 validados en producción ≥1 semana sin reportes: revertir `networkMode` a `'online'`, `refetchOnWindowFocus: 'always'` → `true`, y evaluar si el safety timeout sigue haciendo falta.
5. **H-09:** decidir con producto si el bloqueo de usuarios debe ser inmediato; si sí, implementar el Custom Access Token Hook con claim `role`.

---

## 7. Plan de pruebas y verificación

### Preparación

En un proyecto/branch de Supabase de staging, bajar la expiración del JWT (Authentication → Sessions → *Access token (JWT) expiry*) a **300 segundos** para no esperar una hora por escenario. Restaurar al terminar.

### Escenarios obligatorios (browser real, idealmente Chrome + Safari)

| # | Escenario | Resultado esperado |
| --- | --- | --- |
| 1 | Login → dejar la pestaña **en background** > expiración del token → volver al foco | Los datos cargan solos (refetch on focus); sin skeleton infinito; sin request colgado en la pestaña Network |
| 2 | Login → dejar la pestaña **visible e inactiva** > expiración → interactuar | Ídem 1 |
| 3 | Login → cerrar el navegador → reabrir tras expiración | `INITIAL_SESSION` resuelve, productos visibles; sin página vacía |
| 4 | Simular tab discard (`chrome://discards`) tras expiración → reactivar la pestaña | Ídem 3 |
| 5 | Dos pestañas abiertas → logout en una | La otra redirige a `/login` (storage sync) |
| 6 | Con sesión expirada, ejecutar una mutación de perfil (`/api/profile/update`) | 401 JSON manejado, no `Unexpected token '<'` |
| 7 | Throttling de red "Slow 3G" + reapertura tras expiración | Sin `signOut` fantasma; como mucho perfil fallback del JWT y recuperación posterior |
| 8 | Login normal repetido ×5 | Un solo `fetchUserData` por login (verificar en Network) |

### Instrumentación temporal recomendada

Durante QA, loggear cada evento de auth con timestamp (`console.log('[auth]', event, !!session)`) y verificar en consola que tras `TOKEN_REFRESHED` **no** aparezcan queries a `public.users` ni invalidaciones globales. Retirar los logs antes del release final o dejarlos bajo `NODE_ENV === 'development'`.

### Criterios de aceptación

- Cero estados `loading=false && user=null` con cookies `sb-*` presentes (verificable con un assert temporal en dev).
- Después de 3× el tiempo de expiración del token con la pestaña abierta, la app sigue operativa sin recarga manual.
- Ninguna llamada a `supabase.*` dentro del callback de `onAuthStateChange` (revisión de código).

---

## 8. Referencias

- Supabase JS Reference — `onAuthStateChange`: advertencia sobre callbacks async y deadlocks; recomendación de `setTimeout(..., 0)`. <https://supabase.com/docs/reference/javascript/auth-onauthstatechange>
- Supabase Docs — Server-Side Auth para Next.js (patrón de middleware con `getClaims`). <https://supabase.com/docs/guides/auth/server-side/nextjs>
- Supabase Docs — JWT Signing Keys (requisito para validación local de `getClaims`). <https://supabase.com/docs/guides/auth/signing-keys>
- Memoria del proyecto (`MEMORY.md`): incidentes previos de caching/static generation (feb 2026) y latencia del trigger `handle_new_user` — contexto de por qué existen los reintentos de `fetchUserData`.
