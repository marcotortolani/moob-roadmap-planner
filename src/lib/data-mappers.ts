/**
 * Centralized data transformation layer.
 *
 * Converts Supabase snake_case DB rows into camelCase Product/Milestone types.
 * Having a single source of truth prevents drift between fetchProducts() and
 * fetchProduct() transformations in use-products.ts.
 */

import { parseISO, startOfDay } from 'date-fns'
import type {
  Product,
  ProductStage,
  ProductType,
  StageTemplate,
} from './types'

interface DbMilestone {
  id: string
  name: string
  start_date: string
  end_date: string
  status: string
  responsible_id: string | null
  responsible_name: string | null
  product_id: string
}

interface DbCustomUrl {
  id: string
  label: string
  url: string
  product_id: string
}

export interface DbProductStage {
  id: string
  name: string
  sort_order: number
  completed: boolean
  completed_at: string | null
  completed_by_id: string | null
  responsible_id: string | null
  responsible_name: string | null
  product_id: string
}

export interface DbStageTemplate {
  id: string
  name: string
  sort_order: number
  product_type_id: string
}

export interface DbProductType {
  id: string
  name: string
  description: string | null
  is_system: boolean
  url_fields: unknown
  created_at: string
  updated_at: string
  stageTemplates?: DbStageTemplate[]
}

interface DbUserRef {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  avatar_url: string | null
}

export interface DbProduct {
  id: string
  name: string
  operator: string
  country: string
  language: string
  client: string | null
  status: string
  start_date: string
  end_date: string
  card_color: string | null
  productive_url: string | null
  vercel_demo_url: string | null
  wp_content_prod_url: string | null
  chatbot_url: string | null
  comments: string | null
  product_type_id?: string | null
  created_at: string
  updated_at: string
  created_by_id: string | null
  updated_by_id: string | null
  milestones?: DbMilestone[]
  customUrls?: DbCustomUrl[]
  stages?: DbProductStage[]
  productType?: DbProductType | null
  createdBy?: DbUserRef | null
  updatedBy?: DbUserRef | null
}

const FALLBACK_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
  '#F7DC6F', '#BB8FCE', '#85C1E2', '#F8B195', '#C06C84',
]

export function generateRandomColor(): string {
  return FALLBACK_COLORS[Math.floor(Math.random() * FALLBACK_COLORS.length)]
}

export function mapDbMilestone(m: DbMilestone) {
  return {
    id: m.id,
    name: m.name,
    startDate: startOfDay(parseISO(m.start_date)),
    endDate: startOfDay(parseISO(m.end_date)),
    status: m.status,
    responsibleId: m.responsible_id ?? null,
    responsibleName: m.responsible_name ?? null,
    productId: m.product_id,
  }
}

/** Etapa del checklist: snake_case de la DB → camelCase de la app. */
export function mapDbProductStage(s: DbProductStage): ProductStage {
  return {
    id: s.id,
    name: s.name,
    sortOrder: s.sort_order,
    completed: s.completed,
    completedAt: s.completed_at ? new Date(s.completed_at) : null,
    completedById: s.completed_by_id ?? null,
    responsibleId: s.responsible_id ?? null,
    responsibleName: s.responsible_name ?? null,
    productId: s.product_id,
  }
}

/** Etapa de plantilla de un tipo de producto. */
export function mapDbStageTemplate(t: DbStageTemplate): StageTemplate {
  return {
    id: t.id,
    name: t.name,
    sortOrder: t.sort_order,
    productTypeId: t.product_type_id,
  }
}

/**
 * Tipo de producto. `url_fields` es jsonb: si viene con una forma inesperada
 * se degrada a array vacío en vez de romper el render del formulario.
 */
export function mapDbProductType(t: DbProductType): ProductType {
  const urlFields = Array.isArray(t.url_fields)
    ? t.url_fields.filter((f): f is string => typeof f === 'string')
    : []

  return {
    id: t.id,
    name: t.name,
    description: t.description ?? null,
    isSystem: t.is_system,
    urlFields,
    stageTemplates:
      t.stageTemplates
        ?.map(mapDbStageTemplate)
        .sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
    createdAt: new Date(t.created_at),
    updatedAt: new Date(t.updated_at),
  }
}

export function mapDbUserRef(u: DbUserRef) {
  return {
    id: u.id,
    name: `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim(),
    email: u.email,
    avatarUrl: u.avatar_url ?? undefined,
  }
}

/**
 * Map a Supabase product row (snake_case) to the app Product type (camelCase).
 * Works for both list queries (no createdBy/updatedBy) and detail queries.
 */
export function mapDbProduct(product: DbProduct): Product {
  return {
    id: product.id,
    name: product.name,
    operator: product.operator,
    country: product.country,
    language: product.language,
    client: product.client ?? null,
    status: product.status as Product['status'],
    startDate: startOfDay(parseISO(product.start_date)),
    endDate: startOfDay(parseISO(product.end_date)),
    cardColor: product.card_color ?? generateRandomColor(),
    productiveUrl: product.productive_url ?? null,
    vercelDemoUrl: product.vercel_demo_url ?? null,
    wpContentProdUrl: product.wp_content_prod_url ?? null,
    chatbotUrl: product.chatbot_url ?? null,
    comments: product.comments ?? null,
    productTypeId: product.product_type_id ?? null,
    productType: product.productType
      ? mapDbProductType(product.productType)
      : null,
    milestones: product.milestones?.map(mapDbMilestone) ?? [],
    customUrls: product.customUrls ?? [],
    stages:
      product.stages
        ?.map(mapDbProductStage)
        .sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
    createdById: product.created_by_id ?? undefined,
    updatedById: product.updated_by_id ?? undefined,
    createdBy: product.createdBy ? mapDbUserRef(product.createdBy) : undefined,
    updatedBy: product.updatedBy ? mapDbUserRef(product.updatedBy) : undefined,
    createdAt: new Date(product.created_at),
    updatedAt: new Date(product.updated_at),
  } as Product
}
