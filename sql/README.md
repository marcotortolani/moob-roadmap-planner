# Scripts SQL — Supabase

Scripts para aplicar manualmente en el **SQL Editor de Supabase**. El código de
la app nunca ejecuta estos scripts: se corren a mano y se deja registro de la
fecha de ejecución.

## Fase 0 — Seguridad crítica

Ejecutar **en este orden**. Ambos son idempotentes y transaccionales
(`BEGIN/COMMIT`, `DROP POLICY IF EXISTS` antes de `CREATE`).

| Orden | Script | Cubre | Estado |
| --- | --- | --- | --- |
| 1 | [`schema/enable-rls.sql`](schema/enable-rls.sql) | DB-03: `ENABLE ROW LEVEL SECURITY` en `products`, `milestones`, `custom_urls`, `holidays`, `users`, `invitations` | Pendiente de aplicar |
| 2 | [`fixes/fix-phase0-security.sql`](fixes/fix-phase0-security.sql) | SEC-01 (trigger fuerza `USER`), SEC-02 (`REVOKE UPDATE` de la columna `role`), SEC-03 (SELECT de `invitations` solo `authenticated` + hash SHA-256 de tokens) | Pendiente de aplicar |

### Qué cambia y por qué importa

- **SEC-01**: `handle_new_user()` deja de leer el rol de `raw_user_meta_data`.
  Todo signup queda como `USER`. El rol real de la invitación lo asigna
  server-side el endpoint `POST /api/invitations/accept` (con el service role,
  tras validar el token y que el email coincide).
- **SEC-02**: se revoca `UPDATE` a nivel de tabla en `public.users` para
  `authenticated`/`anon` y se conceden solo las columnas de perfil
  (`first_name`, `last_name`, `avatar_url`, `updated_at`). El cambio de `role`
  queda exclusivamente para el service role (endpoint `update-role`).
- **SEC-03**: la policy `Read invitations` pasa a `TO authenticated` con rama
  ADMIN (elimina la lectura anónima). Los tokens se almacenan hasheados
  (SHA-256); el enlace del email lleva el token en claro y el backend compara el
  hash. El script re-hashea los tokens en claro existentes para no romper
  enlaces ya enviados.

### Verificación tras aplicar

Cada script termina con `SELECT`s de verificación. Además, pruebas manuales de
escalada de privilegios:

1. Un `USER` intenta `supabase.from('users').update({ role: 'ADMIN' })` desde el
   navegador → debe fallar / afectar 0 filas.
2. Un anónimo intenta `supabase.from('invitations').select('*')` → 0 filas.
3. Signup con `role: 'ADMIN'` en el payload → el usuario queda `USER`; el rol
   correcto se asigna recién al aceptar la invitación.

## Chequeos manuales pendientes en Supabase

No verificables desde el repo (ver `SITE-AUDIT-REPORT.md`, sección 7.3):

- Estado real de RLS por tabla:
  `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';`
- Valor real del enum `Status` (`DEMO` vs `DEMO_OK`, DB-04).
