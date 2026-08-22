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

## Mejoras v1.0

Scripts de las fases del [`PLAN-MEJORAS-2026.md`](../PLAN-MEJORAS-2026.md).
Viven en `migrations/` y se aplican **en orden numérico**, vía `psql` contra la
base de Supabase (no desde la app).

| Orden | Script | Cubre | Estado |
| --- | --- | --- | --- |
| 1 | [`migrations/001-product-types-and-stages.sql`](migrations/001-product-types-and-stages.sql) | Fase 1: tablas `product_types`, `stage_templates`, `product_stages`; columna `products.product_type_id`; seed de los dos tipos de sistema; backfill de productos existentes; RLS e índices | Pendiente de aplicar |
| 2 | [`migrations/002-replace-product-children-stages.sql`](migrations/002-replace-product-children-stages.sql) | Fase 2: `replace_product_children` acepta `p_stages` (4to parámetro) y reemplaza el checklist en la misma transacción que milestones y custom URLs, preservando el avance por snapshot de id | Pendiente de aplicar |
| 3 | [`migrations/003-mailing.sql`](migrations/003-mailing.sql) | Fase 3: tablas `mail_groups`, `mail_group_members`, `mail_rules`, `mail_log`; seed de los grupos Producto / Comercial / IT con sus reglas por defecto; RLS e índices | Pendiente de aplicar |

### Qué cambia y por qué importa

- **Tipos de producto**: un tipo define qué campos de URL muestra el formulario
  (`url_fields`, jsonb) y su plantilla de etapas (`stage_templates`). Se seedean
  dos tipos de sistema: "Portal de contenido" (9 etapas, con `productiveUrl`,
  `wpContentProdUrl` y `chatbotUrl`) y "Genérico / a medida" (sin etapas, solo
  `productiveUrl`).
- **Checklist de etapas**: `product_stages` es el avance operativo de cada
  producto. No reemplaza a `milestones`, que sigue siendo la planificación en el
  calendario.
- **Backfill**: todo producto existente queda como "Portal de contenido" y
  recibe las 9 etapas de la plantilla. El insert de etapas solo corre para
  productos que todavía no tienen ninguna, así el script se puede repetir sin
  duplicar checklists ni pisar avances.
- **RLS**: las tres tablas nacen con políticas. Lectura abierta (igual que
  `products`/`milestones`); escritura de `product_stages` para ADMIN y USER;
  administración de tipos y plantillas solo para ADMIN. Los tipos con
  `is_system = true` no se pueden borrar ni siendo ADMIN.
- **`wp_content_test_url`**: la columna **no se toca**. El campo se retira de la
  UI, los tipos y los mappers en esta fase; el `DROP COLUMN` queda para una
  migración posterior, por si hay que recuperar datos.

- **Mailing por grupos (003)**: una **regla** dice "cuando pasa EVENTO, avisar
  al GRUPO". Eventos: `STAGE_COMPLETED`, `ALL_STAGES_COMPLETED`,
  `READY_FOR_PRODUCTION` y `PRODUCT_LIVE` (este último queda reservado: hoy
  sigue por su flujo propio, `send-product-live`). Una regla con
  `product_type_id` NULL aplica a productos de cualquier tipo.
- **Miembros de grupo**: o un usuario de la app (`user_id`) o un mail externo
  (`email` + `name`). El CHECK obliga a que haya al menos uno de los dos, y los
  índices únicos parciales evitan cargar dos veces a la misma persona en un
  grupo (el mail se compara en minúsculas).
- **Seed de mailing**: los tres grupos de sistema (Producto, Comercial, IT)
  nacen **sin miembros**. Hasta que un ADMIN cargue destinatarios, los eventos
  son un no-op silencioso: la app no falla por no tener el mailing configurado.
- **`mail_log`**: solo lo lee un ADMIN y **no tiene policies de escritura**. Lo
  escribe únicamente el endpoint del server con el service role (que bypassa
  RLS), así ningún cliente puede falsificar auditoría.

### Verificación tras aplicar

Cada script termina con `SELECT`s de verificación. El 001: tipos con su cantidad
de etapas de plantilla, productos sin tipo (debe dar 0), productos sin etapas
(debe dar 0) y estado de RLS en las tres tablas nuevas. El 003: grupos con su
cantidad de miembros, las 3 reglas por defecto (todas `enabled`, sin tipo), RLS
activa en las cuatro tablas nuevas y las policies de `mail_log` (solo una, de
`SELECT`).

## Chequeos manuales pendientes en Supabase

No verificables desde el repo (ver `SITE-AUDIT-REPORT.md`, sección 7.3):

- Estado real de RLS por tabla:
  `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';`
- Valor real del enum `Status` (`DEMO` vs `DEMO_OK`, DB-04).
