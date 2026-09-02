/**
 * Templates de los mails por evento (Fase 3).
 *
 * Reutilizan `EmailLayout` (el mismo header/footer que los mails de invitación
 * y de producto LIVE). Todo el texto va en español.
 *
 * Reglas de contenido (los grupos pueden tener miembros externos):
 *   - Nunca se incluyen ids internos, tokens ni enlaces con credenciales.
 *   - Los enlaces a la app se marcan como "requiere cuenta"; hoy no se manda
 *     ninguno, solo URLs públicas del producto.
 */

import { Hr, Text } from '@react-email/components'
import * as React from 'react'
import { EmailLayout } from '../resend/templates/components/email-layout'

/** Datos del producto que se muestran en el cuerpo del mail. */
export interface EventEmailProduct {
  name: string
  operator: string
  country: string
  language: string
  productiveUrl?: string | null
  vercelDemoUrl?: string | null
  wpContentProdUrl?: string | null
  chatbotUrl?: string | null
  customUrls?: Array<{ label: string; url: string }>
}

interface BaseProps {
  product: EventEmailProduct
  recipientName: string
}

function ProductDetails({ product }: { product: EventEmailProduct }) {
  return (
    <div style={detailsBox}>
      <Text style={detailsTitle}>Producto</Text>
      <table style={table}>
        <tbody>
          <tr>
            <td style={labelCell}>Nombre:</td>
            <td style={valueCell}>{product.name}</td>
          </tr>
          <tr>
            <td style={labelCell}>Operador:</td>
            <td style={valueCell}>{product.operator}</td>
          </tr>
          <tr>
            <td style={labelCell}>País:</td>
            <td style={valueCell}>{product.country}</td>
          </tr>
          <tr>
            <td style={labelCell}>Idioma:</td>
            <td style={valueCell}>{product.language}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function ProductUrls({ product }: { product: EventEmailProduct }) {
  const urls: Array<[string, string]> = []
  if (product.productiveUrl) urls.push(['URL productiva', product.productiveUrl])
  if (product.vercelDemoUrl) urls.push(['URL Demo Vercel', product.vercelDemoUrl])
  if (product.wpContentProdUrl)
    urls.push(['URL de contenido', product.wpContentProdUrl])
  if (product.chatbotUrl) urls.push(['URL de chatbot', product.chatbotUrl])
  for (const custom of product.customUrls ?? []) {
    if (custom.url) urls.push([custom.label, custom.url])
  }

  if (urls.length === 0) {
    return <Text style={mutedText}>Todavía no hay URLs cargadas.</Text>
  }

  return (
    <div style={detailsBox}>
      <Text style={detailsTitle}>URLs</Text>
      <table style={table}>
        <tbody>
          {urls.map(([label, url]) => (
            <tr key={label}>
              <td style={labelCell}>{label}:</td>
              <td style={valueCell}>
                <a href={url} style={link}>
                  {url}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ────────────────────────────────────────────────────────────
// STAGE_COMPLETED
// ────────────────────────────────────────────────────────────

export interface StageCompletedEmailProps extends BaseProps {
  stageName: string
  completedByName?: string | null
  /** Etapas que siguen pendientes, en orden. */
  pendingStages: string[]
}

export const StageCompletedEmail: React.FC<StageCompletedEmailProps> = ({
  product,
  recipientName,
  stageName,
  completedByName,
  pendingStages,
}) => (
  <EmailLayout
    preview={`${product.name}: se completó el ítem "${stageName}"`}
    heading="✅ Ítem del checklist completado"
  >
    <Text style={text}>Hola {recipientName},</Text>

    <Text style={text}>
      Se completó el ítem <strong>{stageName}</strong> del checklist del producto{' '}
      <strong>{product.name}</strong>
      {completedByName ? (
        <>
          , marcada por <strong>{completedByName}</strong>
        </>
      ) : null}
      .
    </Text>

    <ProductDetails product={product} />

    <Hr style={hr} />

    <Text style={detailsTitle}>
      {pendingStages.length === 0
        ? 'No quedan ítems pendientes.'
        : `Ítems pendientes (${pendingStages.length})`}
    </Text>
    {pendingStages.length > 0 && (
      <ul style={list}>
        {pendingStages.map((name) => (
          <li key={name} style={listItem}>
            {name}
          </li>
        ))}
      </ul>
    )}
  </EmailLayout>
)

// ────────────────────────────────────────────────────────────
// ALL_STAGES_COMPLETED
// ────────────────────────────────────────────────────────────

export interface AllStagesCompletedEmailProps extends BaseProps {
  completedByName?: string | null
  /** Total de etapas del checklist. */
  totalStages: number
}

export const AllStagesCompletedEmail: React.FC<
  AllStagesCompletedEmailProps
> = ({ product, recipientName, completedByName, totalStages }) => (
  <EmailLayout
    preview={`${product.name} terminó su checklist y está listo para producción`}
    heading="🎉 Producto terminado"
  >
    <Text style={text}>Hola {recipientName},</Text>

    <Text style={text}>
      El producto <strong>{product.name}</strong> completó los {totalStages}{' '}
      ítems de su checklist
      {completedByName ? (
        <>
          {' '}
          (último ítem marcado por <strong>{completedByName}</strong>)
        </>
      ) : null}
      . Ya está listo para pasar a producción.
    </Text>

    <ProductDetails product={product} />

    <Hr style={hr} />

    <ProductUrls product={product} />
  </EmailLayout>
)

// ────────────────────────────────────────────────────────────
// READY_FOR_PRODUCTION
// ────────────────────────────────────────────────────────────

export interface ReadyForProductionEmailProps extends BaseProps {
  requestedByName: string
  comment?: string | null
}

export const ReadyForProductionEmail: React.FC<
  ReadyForProductionEmailProps
> = ({ product, recipientName, requestedByName, comment }) => (
  <EmailLayout
    preview={`Pedido de pase a producción: ${product.name}`}
    heading="🚦 Pedido de pase a producción"
  >
    <Text style={text}>Hola {recipientName},</Text>

    <Text style={text}>
      <strong>{requestedByName}</strong> solicita el pase a producción del
      producto <strong>{product.name}</strong>.
    </Text>

    <ProductDetails product={product} />

    <Hr style={hr} />

    <ProductUrls product={product} />

    {comment ? (
      <>
        <Hr style={hr} />
        <Text style={detailsTitle}>Comentario de quien lo solicita</Text>
        <Text style={quote}>{comment}</Text>
      </>
    ) : null}
  </EmailLayout>
)

// ────────────────────────────────────────────────────────────
// MILESTONE_REMINDER
// ────────────────────────────────────────────────────────────

export interface MilestoneReminderEmailProps extends BaseProps {
  /** Nombre de la etapa que está por arrancar. */
  milestoneName: string
  /** Fecha de inicio de la etapa, ya formateada en español. */
  startDateLabel: string
  /** Responsable de la etapa, si lo hay. */
  responsibleName?: string | null
}

export const MilestoneReminderEmail: React.FC<MilestoneReminderEmailProps> = ({
  product,
  recipientName,
  milestoneName,
  startDateLabel,
  responsibleName,
}) => (
  <EmailLayout
    preview={`La etapa "${milestoneName}" de ${product.name} arranca el ${startDateLabel}`}
    heading="⏰ Recordatorio: una etapa está por comenzar"
  >
    <Text style={text}>Hola {recipientName},</Text>

    <Text style={text}>
      Te recordamos que la etapa <strong>{milestoneName}</strong> del producto{' '}
      <strong>{product.name}</strong> arranca el{' '}
      <strong>{startDateLabel}</strong> (próximo día hábil).
    </Text>

    <div style={detailsBox}>
      <Text style={detailsTitle}>Etapa</Text>
      <table style={table}>
        <tbody>
          <tr>
            <td style={labelCell}>Nombre:</td>
            <td style={valueCell}>{milestoneName}</td>
          </tr>
          <tr>
            <td style={labelCell}>Inicio:</td>
            <td style={valueCell}>{startDateLabel}</td>
          </tr>
          <tr>
            <td style={labelCell}>Responsable:</td>
            <td style={valueCell}>{responsibleName || 'Sin asignar'}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <Hr style={hr} />

    <ProductDetails product={product} />
  </EmailLayout>
)

// ────────────────────────────────────────────────────────────
// Estilos (mismo criterio inline que el resto de los templates)
// ────────────────────────────────────────────────────────────

const text: React.CSSProperties = {
  fontSize: '16px',
  lineHeight: '26px',
  color: '#333333',
  margin: '0 0 16px',
}

const mutedText: React.CSSProperties = {
  ...text,
  color: '#666666',
  fontSize: '14px',
}

const detailsBox: React.CSSProperties = {
  backgroundColor: '#f6f9fc',
  border: '1px solid #e6ebf1',
  borderRadius: '4px',
  padding: '16px',
  margin: '0 0 16px',
}

const detailsTitle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 700,
  color: '#333333',
  margin: '0 0 8px',
  textTransform: 'uppercase',
}

const table: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
}

const labelCell: React.CSSProperties = {
  fontSize: '14px',
  color: '#666666',
  padding: '4px 8px 4px 0',
  verticalAlign: 'top',
  whiteSpace: 'nowrap',
}

const valueCell: React.CSSProperties = {
  fontSize: '14px',
  color: '#333333',
  padding: '4px 0',
  wordBreak: 'break-all',
}

const link: React.CSSProperties = {
  color: '#556677',
  textDecoration: 'underline',
}

const hr: React.CSSProperties = {
  borderColor: '#e6ebf1',
  margin: '20px 0',
}

const list: React.CSSProperties = {
  margin: '0 0 16px',
  paddingLeft: '20px',
  color: '#333333',
  fontSize: '14px',
  lineHeight: '24px',
}

const listItem: React.CSSProperties = {
  margin: '0 0 4px',
}

const quote: React.CSSProperties = {
  ...text,
  fontStyle: 'italic',
  borderLeft: '3px solid #e6ebf1',
  paddingLeft: '12px',
}
