/**
 * React Query Hooks - Central Export Point
 *
 * All data fetching and mutation hooks for the application
 */

// Products
export {
  useProducts,
  useProduct,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  productKeys,
  type ProductFilters,
  type ProductStageInput,
  type CreateProductInput,
  type UpdateProductInput,
} from './use-products'

// Product Types (tipos de producto + plantillas de etapas)
export {
  useProductTypes,
  useCreateProductType,
  useUpdateProductType,
  useDeleteProductType,
  productTypeKeys,
  type ProductTypeInput,
  type StageTemplateInput,
} from './use-product-types'

// Product Stages (checklist)
export {
  useToggleProductStage,
  type ToggleStageInput,
  type ToggleStageResult,
} from './use-product-stages'

// Mailing (Fase 3: grupos, reglas e historial de envíos — solo ADMIN)
export {
  useMailGroups,
  useMailRules,
  useMailLog,
  useCreateMailGroup,
  useUpdateMailGroup,
  useDeleteMailGroup,
  useAddMailGroupMember,
  useRemoveMailGroupMember,
  useCreateMailRule,
  useSetMailRuleEnabled,
  useDeleteMailRule,
  mailKeys,
  type MailGroupWithMembers,
  type MailGroupPayload,
  type MailRulePayload,
  type AddMailGroupMemberPayload,
} from './use-mail-admin'

// Users (selector de responsables)
export { useAppUsers, userKeys, type AppUserOption } from './use-users'

// Holidays
export {
  useHolidays,
  useCreateHoliday,
  useDeleteHoliday,
  holidayKeys,
} from './use-holidays'

// Operators
export {
  useOperators,
  useCreateOperator,
  useSearchOperators,
  operatorKeys,
} from './use-operators'

// Product Names
export {
  useProductNames,
  useCreateProductName,
  useSearchProductNames,
  productNameKeys,
} from './use-product-names'
