# Plan de Mejoras — Roadmap Planner (v1.0)

> Planificación técnica y funcional para la próxima ronda de mejoras de la app.
> Base: `v0.9.3` (deploy en Vercel, datos en Supabase/Postgres, mailing con Resend).
> Fecha: agosto 2026.

## Resumen ejecutivo

Siete pedidos, agrupados en cinco fases de trabajo. El orden propuesto respeta las dependencias técnicas: primero el modelo de datos (tipos de producto + checklist de etapas + limpieza de campos), después la capa de mailing que se dispara desde esas etapas, después el export a PDF del calendario (independiente), y al final el instructivo, que documenta todo lo anterior.

| # | Pedido | Fase | Esfuerzo estimado |
| --- | ------ | ---- | ----------------- |
| 1 | Permitir todo tipo de producto | Fase 1 + 2 | Alto |
| 2 | Checklist de etapas editable | Fase 1 + 2 | Alto (comparte base con #1) |
| 3 | Sacar campo URL de test | Fase 1 | Bajo |
| 4 | Mail por etapa terminada | Fase 3 | Medio |
| 5 | Gestión customizable de grupos de mailing | Fase 3 | Alto |
| 6 | Botón imprimir/exportar calendario a PDF | Fase 4 | Medio |
| 7 | Mini instructivo (PDF) | Fase 5 | Bajo |

Dependencias clave:

- El **checklist de etapas** (#2) es la base del sistema de **tipos de producto** (#1): un tipo de producto se define, en la práctica, por su plantilla de etapas.
- El **mailing por etapas** (#4 y #5) depende de que exista el checklist: los eventos que disparan mails son "etapa completada", "producto terminado", "producto listo para pasar a PROD".
- El **export a PDF** (#6) es independiente y puede desarrollarse en paralelo.

---

## Fase 1 — Modelo de datos: tipos de producto y etapas

**Objetivo**: que la app deje de asumir que todo producto es un portal de contenido, sin perder nada de lo que hoy funciona para portales.

### 1.1 Concepto: tipo de producto = plantilla de etapas

Se introduce la entidad **ProductType** (tipo de producto). Cada tipo define:

- Nombre y descripción (ej.: "Portal de contenido", "Sitio web interno", "Desarrollo a medida").
- Qué campos de URL aplican (un portal necesita URL de prod, content y chatbot; un sitio interno quizás solo URL productiva).
- Una **plantilla de etapas** por defecto: cuántas etapas, cómo se llaman, en qué orden.

Al crear un producto se elige el tipo, y la app precarga el checklist de etapas de esa plantilla. Desde ahí, el checklist es 100 % editable por producto: se pueden renombrar, agregar, quitar y reordenar etapas, y asignar un responsable a cada una.

### 1.2 Tipos iniciales (seed)

**Portal de contenido** (comportamiento actual de la app), con estas etapas por defecto según lo pedido:

1. Diseñar el portal
2. Desarrollar el portal
3. URL de prod
4. URL de content
5. URL de chatbot
6. Pedido de términos y condiciones
7. Generar contenido
8. Calendarizar contenido
9. Subir contenido

**Genérico / a medida**: sin etapas precargadas; el creador del producto arma el checklist desde cero (indica cuántas etapas, nombres y responsables). Cubre casos como el sitio web de la empresa.

Los ADMIN podrán crear tipos nuevos y editar las plantillas desde una pantalla de administración (Fase 2).

### 1.3 Cambios de schema (Prisma + migración SQL en Supabase)

Nuevos modelos:

```prisma
model ProductType {
  id          String   @id @default(cuid())
  name        String   @unique
  description String?
  isSystem    Boolean  @default(false)  // "Portal de contenido" no se puede borrar
  urlFields   Json     // qué campos de URL muestra el form para este tipo
  products    Product[]
  stageTemplates StageTemplate[]
}

model StageTemplate {
  id            String      @id @default(cuid())
  name          String
  order         Int
  productType   ProductType @relation(...)
  productTypeId String
}

model ProductStage {
  id            String    @id @default(cuid())
  name          String
  order         Int
  completed     Boolean   @default(false)
  completedAt   DateTime?
  completedById String?   // usuario que la marcó
  responsibleId String?   // User responsable (opcional)
  responsibleName String? // o texto libre para externos
  product       Product   @relation(...)
  productId     String
}
```

Cambios en `Product`:

- Agregar `productTypeId` (FK a `ProductType`). Migración: todos los productos existentes se asignan al tipo "Portal de contenido".
- **Eliminar `wpContentTestUrl`** (pedido #3, "sacar campo URL de test"). Migración en dos pasos: primero se retira del form y la UI, en una migración posterior se dropea la columna (por si hay que recuperar datos).

### 1.4 Relación con el modelo `Milestone` existente

Los milestones actuales (con rango de fechas y status propio) **se mantienen tal cual**: sirven para planificar en el tiempo y se ven en el calendario. El checklist de etapas es otra cosa: estado de avance operativo, sin fechas obligatorias. Conviven:

- **Milestone** = "qué está planificado para cuándo" (vista calendario).
- **ProductStage** = "qué se hizo y qué falta" (checklist + disparador de mails).

Esto evita una migración riesgosa de milestones y mantiene el calendario intacto.

### 1.5 Entregables Fase 1

- [ ] Migración SQL (nuevas tablas + `product_type_id` + backfill de productos existentes).
- [ ] Políticas RLS para las tablas nuevas (mismo criterio que `products`).
- [ ] Seed de los dos tipos iniciales con sus plantillas.
- [ ] Actualización de `prisma/schema.prisma`, `src/lib/types.ts` (tipos + schemas Zod) y `src/lib/data-mappers.ts`.
- [ ] Retirar `wpContentTestUrl` de types, form, export y detalle de producto.

---

## Fase 2 — UI: tipos de producto y checklist

**Objetivo**: que crear y seguir un producto de cualquier tipo sea tan fluido como hoy lo es para portales.

### 2.1 Formulario de producto (`src/components/product-form/`)

- Nuevo primer paso: **selector de tipo de producto**. Según el tipo elegido:
  - Se muestran solo los campos de URL que aplican (`urlFields` del tipo).
  - Se precarga el checklist de etapas de la plantilla, editable antes de guardar.
- Editor de etapas dentro del form: agregar, renombrar, reordenar (drag), eliminar, asignar responsable (combobox de usuarios + texto libre).

### 2.2 Checklist en el detalle del producto (`product-detail-modal.tsx`)

- Nueva sección "Etapas" con checkboxes: marcar/desmarcar completada, con quién y cuándo se completó.
- Barra de progreso (ej.: "6 de 9 etapas completadas") visible también en `product-card.tsx`.
- Al marcar la última etapa, ofrecer actualizar el status del producto (ej. a `DEMO_OK`).
- Toda mutación pasa por server actions con validación Zod y registro en `ProductHistory` (patrón existente).

### 2.3 Administración de tipos (solo ADMIN)

- Nueva pantalla (o sección en herramientas existentes): CRUD de tipos de producto y sus plantillas de etapas.
- El tipo "Portal de contenido" es de sistema: editable en su plantilla, no eliminable.

### 2.4 Entregables Fase 2

- [ ] Selector de tipo + campos condicionales en el form.
- [ ] Editor de checklist (form y detalle).
- [ ] Progreso de etapas en card y detalle.
- [ ] Pantalla admin de tipos y plantillas.
- [ ] Filtro por tipo de producto en la home (junto a los filtros existentes).
- [ ] Tests (Vitest) de los schemas Zod nuevos y de la lógica de progreso.

---

## Fase 3 — Mailing por grupos y eventos

**Objetivo**: avisar por mail a la gente correcta en el momento correcto, sin spamear al resto, y que todo sea configurable sin tocar código.

### 3.1 Modelo de datos

```prisma
model MailGroup {
  id      String            @id @default(cuid())
  name    String            @unique   // "Producto", "Comercial", "IT"...
  members MailGroupMember[]
  rules   MailRule[]
}

model MailGroupMember {
  id        String  @id @default(cuid())
  group     MailGroup @relation(...)
  groupId   String
  userId    String?   // usuario de la app, o...
  email     String?   // ...mail externo (no usuario)
  name      String?   // nombre para mostrar en externos
}

model MailRule {
  id        String    @id @default(cuid())
  event     MailEvent // ver enum abajo
  group     MailGroup @relation(...)
  groupId   String
  enabled   Boolean   @default(true)
  productTypeId String? // opcional: solo para productos de cierto tipo
}

enum MailEvent {
  STAGE_COMPLETED        // se completó una etapa del checklist
  ALL_STAGES_COMPLETED   // producto terminado (checklist completo)
  READY_FOR_PRODUCTION   // terminado pero no productivo → pedido a PROD para IT
  PRODUCT_LIVE           // ya existe hoy (send-product-live), se integra al sistema
}
```

Configuración inicial (seed, editable después):

| Grupo | Evento | Contenido del mail |
| ----- | ------ | ------------------ |
| Producto | `STAGE_COMPLETED` | Qué etapa se completó, de qué producto, quién, qué falta |
| Comercial | `ALL_STAGES_COMPLETED` | Producto terminado y listo para producción |
| IT | `READY_FOR_PRODUCTION` | Pedido de pase a PROD: producto, URLs, responsable |

### 3.2 Disparadores

- Al marcar una etapa como completada (server action de Fase 2) se evalúan las `MailRule` activas y se encolan los envíos.
- `READY_FOR_PRODUCTION` se dispara con un **botón explícito** en el detalle del producto ("Solicitar pase a PROD"), no automáticamente: es un pedido formal a IT.
- Envío vía la infraestructura Resend existente (`src/lib/resend/`): se agregan templates `stage-completed-email.tsx`, `product-ready-email.tsx`, `request-prod-email.tsx` reutilizando `email-layout.tsx`.
- Los envíos se hacen server-side (route handler / server action) con rate-limit y sin bloquear la mutación principal (fire-and-forget con registro de errores).

### 3.3 UI de administración de mailing (ADMIN)

- CRUD de grupos: crear grupo, agregar miembros (usuarios de la app por combobox, o mail externo con nombre).
- CRUD de reglas: evento → grupo, activable/desactivable, opcionalmente restringido a un tipo de producto.
- Log simple de envíos (fecha, evento, destinatarios, resultado) para poder auditar "¿le llegó el mail a IT?".

### 3.4 Entregables Fase 3

- [ ] Migración: `mail_groups`, `mail_group_members`, `mail_rules`, `mail_log` + RLS.
- [ ] Seed de grupos Producto / Comercial / IT con sus reglas por defecto.
- [ ] Templates de mail nuevos en `src/lib/resend/templates/`.
- [ ] Motor de reglas: evento → resolver destinatarios → enviar → loguear.
- [ ] Botón "Solicitar pase a PROD" en el detalle del producto.
- [ ] Pantalla admin de grupos, reglas y log de envíos.
- [ ] Verificar límites del plan de Resend (volumen esperado de mails/día).

---

## Fase 4 — Export del calendario a PDF

**Objetivo**: botón en la vista calendario que genera un PDF del roadmap, con rango y contenido totalmente configurables.

### 4.1 UX propuesta

Botón "Exportar PDF" en el header del calendario (`src/components/calendar/calendar-header.tsx`) que abre un modal de configuración:

- **Rango**: presets de un clic — "Mes actual", "Últimos 3 meses", "Últimos 6 meses", "Año actual", "Año pasado + actual" — más rango custom (mes/año desde → mes/año hasta).
- **Contenido**: respetar los filtros activos de la vista (operador, país, status, etc.) con opción de "incluir todo"; incluir/excluir feriados; incluir/excluir milestones.
- **Formato**: orientación (apaisado por defecto), un mes por página, portada opcional con título y fecha de generación.
- Vista previa antes de descargar.

### 4.2 Enfoque técnico

Generación **client-side** con una ruta de impresión dedicada:

1. Nueva ruta `/(main)/print/calendar` que renderiza N meses en un layout limpio (sin header de la app, sin interacciones, colores de card preservados con `print-color-adjust`).
2. CSS `@media print` + `page-break-after` por mes.
3. El botón abre esa ruta con la configuración y dispara `window.print()` → el usuario guarda como PDF desde el diálogo nativo. Es el enfoque más robusto para fidelidad visual y no agrega dependencias pesadas.
4. Alternativa evaluada y descartada: `jsPDF`/`html2canvas` (rasteriza, pesa, pierde nitidez en texto) y generación server-side con Playwright (infra extra en Vercel innecesaria para este caso).

Se reutiliza la lógica de grilla de `calendar-grid.tsx` extrayendo lo compartido, sin duplicar el cálculo de solapamiento de productos.

### 4.3 Entregables Fase 4

- [ ] Modal de configuración de export con presets + rango custom.
- [ ] Ruta de impresión multi-mes con CSS print.
- [ ] Preservación de colores de cards y feriados en papel.
- [ ] Probar en Chrome/Safari/Firefox y en apaisado A4.

---

## Fase 5 — Mini instructivo (PDF)

**Objetivo**: guía en PDF, concreta y simple, de cómo usar la app con todas las mejoras. El video lo produce Marco a partir del documento.

### 5.1 Contenido propuesto

1. Ingreso y roles (qué puede hacer cada rol).
2. Crear un producto: elegir tipo, completar datos, armar el checklist.
3. Seguimiento: marcar etapas, ver progreso, historial.
4. Vistas: lista y calendario, filtros, feriados.
5. Exportar: Excel/CSV y calendario a PDF.
6. Mailing: qué mails salen, cuándo y a quién; cómo administrar grupos (para ADMIN).
7. Solicitar pase a PROD.
8. FAQ corto (contraseña, invitaciones, permisos).

### 5.2 Producción

- Se escribe en Markdown en `docs/` con capturas reales de la app ya actualizada.
- Se convierte a PDF con estilo prolijo (pandoc + Chrome headless, mismo pipeline que ya se usó para reportes).
- Estructura pensada para que cada sección sea un capítulo del video (guion implícito).

### 5.3 Entregables Fase 5

- [ ] `docs/guia-uso/instructivo.md` con capturas.
- [ ] `Instructivo-Roadmap-Planner.pdf` versionado.

---

## Orden de ejecución y dependencias

```mermaid
graph LR
    F1[Fase 1<br/>Modelo de datos] --> F2[Fase 2<br/>UI tipos + checklist]
    F2 --> F3[Fase 3<br/>Mailing]
    F1 --> F4[Fase 4<br/>Export PDF]
    F3 --> F5[Fase 5<br/>Instructivo]
    F4 --> F5
```

La Fase 4 (export PDF) no depende de tipos ni mailing: puede hacerse en paralelo con la Fase 2 o 3 si conviene mostrar resultados rápido.

## Riesgos y decisiones a validar

1. **Drop de `wp_content_test_url`**: confirmar que nadie usa ese dato antes de dropear la columna (la retirada de la UI es inmediata; el drop físico, en una migración posterior).
2. **Etapas vs. milestones**: la propuesta los mantiene separados (checklist operativo vs. planificación en calendario). Validar que no se espera que las etapas aparezcan en el calendario; si se esperara, se agrega fecha opcional a `ProductStage` más adelante sin romper nada.
3. **Volumen de mails**: con `STAGE_COMPLETED` activo, un producto de 9 etapas genera 9 mails al grupo Producto. Si resulta ruidoso, la regla se desactiva o se cambia a resumen diario (el modelo de reglas lo permite a futuro).
4. **Mails a externos**: los destinatarios externos no pasan por auth; cuidar que los mails no incluyan links que requieran login sin aclararlo, y no exponer datos sensibles.
5. **RLS**: toda tabla nueva nace con políticas RLS desde el día uno (lección de la auditoría de agosto).

## Criterios de aceptación globales

- [ ] Un producto tipo "Portal de contenido" se crea exactamente igual que hoy, con su checklist de 9 etapas precargado.
- [ ] Se puede crear un producto de tipo genérico definiendo etapas y responsables a medida.
- [ ] Completar una etapa dispara mail solo al grupo configurado; completar todas dispara mail a Comercial; el botón de pase a PROD dispara mail a IT.
- [ ] Los grupos aceptan usuarios de la app y mails externos, y todo es administrable desde la UI sin deploy.
- [ ] Desde el calendario se exporta un PDF de cualquier rango (mes, meses, años) en menos de 3 clics.
- [ ] El campo URL de test ya no existe en ningún form ni export.
- [ ] Existe el instructivo en PDF actualizado a la versión final.
