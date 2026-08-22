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
