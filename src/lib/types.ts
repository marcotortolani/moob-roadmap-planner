'use client'

import { z } from 'zod'
import { COUNTRIES } from './countries'
import { ENABLED_LANGUAGES } from './languages'

export type User = {
  id: string
  name: string
  email: string
  role: 'ADMIN' | 'USER' | 'GUEST' | 'BLOCKED'
  avatarUrl?: string
  authUserId?: string // Supabase auth user ID
}

export enum Status {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  DEMO_OK = 'DEMO_OK',
  LIVE = 'LIVE',
}

export enum MilestoneStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export const MilestoneSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1, 'El nombre de la etapa es requerida.'),
    startDate: z.date({ required_error: 'La fecha de inicio es requerida.' }),
    endDate: z.date({
      required_error: 'La fecha de finalización es requerida.',
    }),
    status: z.nativeEnum(MilestoneStatus),
    responsibleId: z.string().nullable().optional(),
    responsibleName: z.string().nullable().optional(),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'La fecha de finalización no puede ser anterior a la de inicio.',
    path: ['endDate'],
  })

export const CustomUrlSchema = z.object({
  id: z.string().optional(),
  label: z.string().min(1, 'La etiqueta es requerida.'),
  url: z.string().url('URL inválida.'),
})

/**
 * Etapa del checklist de un producto. A diferencia de los hitos (Milestone),
 * no tiene fechas: representa avance operativo, no planificación.
 */
export const ProductStageSchema = z.object({
  id: z.string().optional(),
  name: z
    .string()
    .min(1, 'El nombre del ítem es requerido.')
    .transform((val) => val.trim()),
  sortOrder: z.number().int('El orden debe ser un número entero.').min(0),
  completed: z.boolean().default(false),
  completedAt: z.date().nullable().optional(),
  completedById: z.string().nullable().optional(),
  responsibleId: z.string().nullable().optional(),
  responsibleName: z.string().nullable().optional(),
})

/** Etapa de la plantilla de un tipo de producto. */
export const StageTemplateSchema = z.object({
  id: z.string().optional(),
  name: z
    .string()
    .min(1, 'El nombre del ítem es requerido.')
    .transform((val) => val.trim()),
  sortOrder: z.number().int('El orden debe ser un número entero.').min(0),
})

/** Tipo de producto: campos de URL aplicables + plantilla de etapas. */
export const ProductTypeSchema = z.object({
  id: z.string().optional(),
  name: z
    .string()
    .min(1, 'El nombre del tipo es requerido.')
    .transform((val) => val.trim()),
  description: z.string().nullable().optional(),
  isSystem: z.boolean().default(false),
  urlFields: z.array(z.string()).default([]),
  stageTemplates: z.array(StageTemplateSchema).optional(),
})

const countryCodes = COUNTRIES.map((c) => c.code) as [string, ...string[]]
const languageCodes = ENABLED_LANGUAGES.map((l) => l.code) as [
  string,
  ...string[],
]

export const ProductSchema = z
  .object({
    name: z
      .string()
      .min(1, 'El nombre del producto es requerido.')
      .transform((val) => val.trim()),
    // Operador, país e idioma son OPCIONALES (útil para productos genéricos).
    // Las columnas en la DB son NOT NULL text: el guardado normaliza a '' cuando
    // vienen vacías (ver use-products.ts).
    operator: z
      .string()
      .trim()
      .optional()
      .transform((val) => val ?? ''),
    country: z
      .enum(countryCodes, {
        errorMap: () => ({ message: 'País inválido.' }),
      })
      .or(z.literal(''))
      .optional()
      .transform((val) => val ?? ''),
    language: z
      .enum(languageCodes, {
        errorMap: () => ({ message: 'Idioma inválido.' }),
      })
      .or(z.literal(''))
      .optional()
      .transform((val) => val ?? ''),
    // Cliente: texto libre opcional, disponible para todos los productos.
    client: z
      .string()
      .trim()
      .optional()
      .transform((val) => val ?? ''),
    startDate: z.date({ required_error: 'La fecha de inicio es requerida.' }),
    endDate: z.date({
      required_error: 'La fecha de finalización es requerida.',
    }),
    productiveUrl: z.string().url('URL inválida.').or(z.literal('')),
    vercelDemoUrl: z.string().url('URL inválida.').or(z.literal('')),
    wpContentProdUrl: z.string().url('URL inválida.').or(z.literal('')),
    chatbotUrl: z.string().url('URL inválida.').or(z.literal('')),
    comments: z.string().optional(),
    cardColor: z.string().regex(/^#[0-9a-fA-F]{6,9}$/, 'Color inválido.'),
    status: z.nativeEnum(Status),
    productTypeId: z.string().optional(),
    milestones: z.array(MilestoneSchema).optional(),
    customUrls: z.array(CustomUrlSchema).optional(),
    stages: z.array(ProductStageSchema).optional(),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'La fecha de finalización no puede ser anterior a la de inicio.',
    path: ['endDate'],
  })

export type ProductFormData = z.infer<typeof ProductSchema>

export type Milestone = {
  id: string
  name: string
  startDate: Date
  endDate: Date
  status: MilestoneStatus
  responsibleId: string | null
  responsibleName: string | null
  productId: string
}

export type CustomUrl = {
  id: string
  label: string
  url: string
}

export type ProductStage = {
  id: string
  name: string
  sortOrder: number
  completed: boolean
  completedAt: Date | null
  completedById: string | null
  responsibleId: string | null
  responsibleName: string | null
  productId: string
}

export type StageTemplate = {
  id: string
  name: string
  sortOrder: number
  productTypeId: string
}

export type ProductType = {
  id: string
  name: string
  description: string | null
  isSystem: boolean
  /** Nombres (camelCase) de los campos de URL que muestra el form para este tipo. */
  urlFields: string[]
  stageTemplates: StageTemplate[]
  createdAt: Date
  updatedAt: Date
}

export type ProductStageFormData = z.infer<typeof ProductStageSchema>
export type StageTemplateFormData = z.infer<typeof StageTemplateSchema>
export type ProductTypeFormData = z.infer<typeof ProductTypeSchema>

export type Product = {
  id: string
  name: string
  operator: string
  country: string
  language: string
  client: string | null
  startDate: Date
  endDate: Date
  productiveUrl: string | null
  vercelDemoUrl: string | null
  wpContentProdUrl: string | null
  chatbotUrl: string | null
  comments: string | null
  cardColor: string
  status: Status
  productTypeId?: string | null
  productType?: ProductType | null
  milestones: Milestone[]
  customUrls: CustomUrl[]
  stages: ProductStage[]
  createdAt: Date
  createdBy: User
  updatedAt: Date | null
  updatedBy: User | null
}

export type Holiday = {
  id: string
  date: Date
  name: string
}

export const HolidaySchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1, 'El nombre es requerido.'),
    date: z.date({ required_error: 'La fecha de inicio es requerida.' }),
    endDate: z.date().optional(),
  })
  .refine(
    (data) => {
      if (!data.endDate) return true
      return data.endDate >= data.date
    },
    {
      message: 'La fecha de fin no puede ser anterior a la fecha de inicio.',
      path: ['endDate'],
    },
  )

export type HolidayFormData = z.infer<typeof HolidaySchema>

export const UserProfileSchema = z.object({
  firstName: z.string().min(1, 'El nombre es requerido.'),
  lastName: z.string().min(1, 'El apellido es requerido.'),
  avatarUrl: z.string().optional(),
})

export type UserProfileFormData = z.infer<typeof UserProfileSchema>

// Drag and Drop Types
export type DragCardType = 'first' | 'last' | 'middle' | 'single'

export interface ProductDragData {
  productId: string
  type: DragCardType
  date: Date
  product: Product
}

export interface DayCellDropData {
  date: Date
  isHoliday: boolean
  isBusinessDay: boolean
}

// New types for Operator and ProductName
export type Operator = {
  id: string
  name: string
  normalizedName: string
  createdById: string | null
  createdAt: Date
  updatedAt: Date
}

export type ProductName = {
  id: string
  name: string
  normalizedName: string
  description: string | null
  createdById: string | null
  createdAt: Date
  updatedAt: Date
}

// Zod schemas for CRUD operations
export const OperatorSchema = z.object({
  id: z.string().optional(),
  name: z
    .string()
    .min(1, 'El nombre del operador es requerido.')
    .transform((val) => val.trim()),
})

export const ProductNameSchema = z.object({
  id: z.string().optional(),
  name: z
    .string()
    .min(1, 'El nombre es requerido.')
    .transform((val) => val.trim()),
  description: z.string().optional(),
})

export type OperatorFormData = z.infer<typeof OperatorSchema>
export type ProductNameFormData = z.infer<typeof ProductNameSchema>
