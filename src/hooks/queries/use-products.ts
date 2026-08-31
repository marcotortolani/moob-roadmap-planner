'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import type { Product } from '@/lib/types'
import { mapDbProduct, type DbProduct, generateRandomColor } from '@/lib/data-mappers'
import type { Milestone, CustomUrl } from '@/lib/types'
import { buildStageRows, type StageInput } from '@/lib/stages'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/auth-context'
import { logAuditEventFromClient } from '@/lib/audit-client'

/**
 * Serializa una fecha del calendario como string date-only `yyyy-MM-dd` tomando
 * los componentes LOCALES. Las fechas de producto y de etapa son "días" (no
 * instantes): guardarlas con `toISOString()` aplica el offset de zona y en
 * UTC+/UTC- corre el día (p.ej. en España, el 1/09 se guardaba como 31/08 22:00).
 * Guardar solo el día, sin hora ni zona, hace que la fecha elegida sea exactamente
 * la que se persiste y se relee. Las columnas son timestamp(3) sin zona, así que
 * Postgres interpreta 'yyyy-MM-dd' como medianoche local del mismo día.
 */
function toDateOnly(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

/** Maps app Milestone objects to DB row format for insert operations. */
function buildMilestoneRows(milestones: Milestone[], productId: string, now: string, preserveIds = false) {
  return milestones.map((m) => ({
    id: (preserveIds && m.id) ? m.id : crypto.randomUUID(),
    name: m.name,
    start_date: toDateOnly(m.startDate),
    end_date: toDateOnly(m.endDate),
    status: m.status,
    responsible_id: m.responsibleId ?? null,
    responsible_name: m.responsibleName ?? null,
    product_id: productId,
    created_at: now,
    updated_at: now,
  }))
}

/** Maps app CustomUrl objects to DB row format for insert operations. */
function buildCustomUrlRows(customUrls: CustomUrl[], productId: string, preserveIds = false) {
  return customUrls.map((url) => ({
    id: (preserveIds && url.id) ? url.id : crypto.randomUUID(),
    label: url.label,
    url: url.url,
    product_id: productId,
  }))
}

/**
 * Etapas tal como las manda el formulario (checklist editable).
 * El completado NO se edita desde el form: lo preserva la RPC (ver
 * sql/migrations/002-replace-product-children-stages.sql).
 */
export type ProductStageInput = StageInput

/**
 * DATA-01: Reemplaza los hijos de un producto (milestones + custom_urls +
 * product_stages) de
 * forma atómica vía la RPC `replace_product_children` (delete+insert dentro de
 * una transacción de Postgres). Antes esto se hacía con delete()+insert()
 * separados y sin transacción: si el insert fallaba, el producto quedaba sin
 * hijos y la mutación reportaba éxito. Cualquier error se propaga con throw
 * para que la mutación entre en onError y el rollback optimista actúe.
 *
 * Requiere el script SQL: sql/fixes/replace-product-children.sql
 */
async function replaceProductChildren(
  productId: string,
  milestones: ReturnType<typeof buildMilestoneRows> | null,
  customUrls: ReturnType<typeof buildCustomUrlRows> | null,
  stages: ReturnType<typeof buildStageRows> | null = null,
): Promise<void> {
  const supabase = createClient()
  // NULL (no undefined) le indica a la RPC "no tocar ese conjunto de hijos".
  // Cast: los tipos generados de Supabase aún no incluyen esta función RPC;
  // se tipa la llamada localmente para no depender de regenerar database.types.
  // .bind(supabase) es CRÍTICO: sin él, `const rpc = supabase.rpc` desprende el
  // método del cliente y al invocarlo `this` es undefined → supabase-js hace
  // `this.rest.rpc(...)` y tira "Cannot read properties of undefined (reading 'rest')".
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message: string } | null }>
  const { error } = await rpc('replace_product_children', {
    p_product_id: productId,
    p_milestones: milestones ?? null,
    p_custom_urls: customUrls ?? null,
    p_stages: stages ?? null,
  })

  if (error) {
    console.error('Error replacing product children:', error)
    throw new Error(error.message)
  }
}

/**
 * Query Keys for Products
 */
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (filters?: ProductFilters) => [...productKeys.lists(), filters] as const,
  details: () => [...productKeys.all, 'detail'] as const,
  detail: (id: string) => [...productKeys.details(), id] as const,
}

export interface ProductFilters {
  status?: string
  operator?: string
  country?: string
  language?: string
  year?: number
  quarter?: number
}

/**
 * Fetch all products with optional filters
 *
 * NOTE: This is optimized for LIST view - doesn't fetch creator/updater info
 * to reduce JOINs and improve performance. For full product details with user info,
 * use fetchProduct(id) or useProduct(id) hook.
 */
async function fetchProducts(filters?: ProductFilters): Promise<Product[]> {
  const supabase = createClient()
  let query = supabase
    .from('products')
    .select(`
      id,
      name,
      operator,
      country,
      language,
      client,
      status,
      start_date,
      end_date,
      card_color,
      productive_url,
      vercel_demo_url,
      wp_content_prod_url,
      chatbot_url,
      comments,
      created_at,
      updated_at,
      created_by_id,
      updated_by_id,
      product_type_id,
      milestones(id, name, start_date, end_date, status, responsible_id, responsible_name, product_id),
      customUrls:custom_urls(id, label, url, product_id),
      stages:product_stages(id, name, sort_order, completed, completed_at, completed_by_id, responsible_id, responsible_name, product_id),
      productType:product_types(id, name, description, is_system, url_fields, created_at, updated_at)
    `)
    .order('start_date', { ascending: false })

  // Apply filters
  if (filters?.status) {
    query = query.eq('status', filters.status)
  }
  if (filters?.operator) {
    query = query.eq('operator', filters.operator)
  }
  if (filters?.country) {
    query = query.eq('country', filters.country)
  }
  if (filters?.language) {
    query = query.eq('language', filters.language)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching products:', error)
    throw new Error(error.message)
  }

  return (data || []).map((product) => mapDbProduct(product as unknown as DbProduct))
}

/**
 * Hook to fetch all products with optional filters.
 *
 * Waits for auth to initialize before firing to prevent a race condition
 * where the Supabase browser client hasn't restored its session yet,
 * causing RLS to return 0 rows and React Query to cache an empty result.
 *
 * ✅ SPRINT 6.2: Optimized staleTime for product data (2 minutes)
 * Products change frequently, so keep staleTime relatively short.
 * Optimistic updates handle real-time mutations anyway.
 */
export function useProducts(filters?: ProductFilters) {
  const { loading: authLoading, user } = useAuth()

  const query = useQuery({
    queryKey: [...productKeys.list(filters), user?.id],
    queryFn: () => fetchProducts(filters),
    staleTime: 2 * 60 * 1000, // 2 minutes (Sprint 6.2 - was 30 seconds)
    gcTime: 10 * 60 * 1000, // 10 minutes cache
    enabled: !authLoading && !!user,
    // RC4 FIX (defensive): 'always' ignores staleTime and always fetches in background
    // on window focus. Ensures products recover from post-inactivity freeze even if
    // RC1-RC3 fixes miss an edge case.
    refetchOnWindowFocus: 'always',
  })

  return {
    ...query,
    // v0.8.4 FIX: React Query v5 sets isPending=true for disabled queries.
    // When user=null (not authenticated), the query is disabled but isPending=true,
    // causing infinite skeleton. Override: show loading only when auth is initializing
    // OR the query is actively fetching (isLoading = status==='pending' && fetchStatus==='fetching').
    isPending: authLoading || query.isLoading,
  }
}

/**
 * Fetch a single product by ID
 */
async function fetchProduct(id: string): Promise<Product> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('products')
    .select(`
      *,
      milestones(*),
      customUrls:custom_urls(*),
      stages:product_stages(*),
      productType:product_types(*, stageTemplates:stage_templates(id, name, sort_order, product_type_id)),
      createdBy:created_by_id(id, email, first_name, last_name, avatar_url),
      updatedBy:updated_by_id(id, email, first_name, last_name, avatar_url)
    `)
    .eq('id', id)
    .single()

  if (error) {
    console.error('Error fetching product:', error)
    throw new Error(error.message)
  }

  if (!data) {
    throw new Error('Product not found')
  }

  return mapDbProduct(data as unknown as DbProduct)
}

/**
 * Hook to fetch a single product by ID.
 * Uses list cache as initialData to avoid redundant fetch when product
 * is already available from the list query.
 */
export function useProduct(id: string) {
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => fetchProduct(id),
    enabled: !!id,
    initialData: () => {
      // Check all list query caches for this product
      const listQueries = queryClient.getQueriesData<Product[]>({
        queryKey: productKeys.lists(),
      })
      for (const [, data] of listQueries) {
        const product = data?.find((p) => p.id === id)
        if (product) return product
      }
      return undefined
    },
    // Mark initialData as potentially stale so detail query still fetches
    // fresh data with user relations in background
    initialDataUpdatedAt: 0,
  })
}

/**
 * Payload de creación: igual que Product pero con el checklist en el formato
 * liviano que produce el formulario (sin ids ni estado de completado).
 */
export type CreateProductInput = Omit<
  Product,
  'id' | 'createdAt' | 'updatedAt' | 'stages'
> & { stages?: ProductStageInput[] }

/** Payload de actualización parcial, con el mismo criterio para `stages`. */
export type UpdateProductInput = Partial<Omit<Product, 'stages'>> & {
  id: string
  stages?: ProductStageInput[]
}

/**
 * Create a new product
 */
async function createProduct(product: CreateProductInput): Promise<Product> {
  const supabase = createClient()
  // Generate ID (Prisma uses cuid, but UUID is compatible)
  const newId = crypto.randomUUID()
  const now = new Date().toISOString()

  // Generate random color if not provided
  const cardColor = product.cardColor || generateRandomColor()

  // 1. Insert the product
  const { data, error } = await supabase
    .from('products')
    .insert({
      id: newId,
      name: product.name,
      // operator/country/language: columnas NOT NULL text → '' cuando vienen vacías.
      operator: product.operator ?? '',
      country: product.country ?? '',
      language: product.language ?? '',
      // client: columna nullable → '' o undefined se normaliza a null.
      client: product.client || null,
      start_date: toDateOnly(product.startDate),
      end_date: toDateOnly(product.endDate),
      // Normalize URL fields: empty strings → null
      productive_url: product.productiveUrl || null,
      vercel_demo_url: product.vercelDemoUrl || null,
      wp_content_prod_url: product.wpContentProdUrl || null,
      chatbot_url: product.chatbotUrl || null,
      comments: product.comments,
      card_color: cardColor,
      status: product.status,
      product_type_id: product.productTypeId || null,
      created_by_id: product.createdById,
      updated_by_id: product.updatedById,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single()

  if (error) {
    console.error('Error creating product:', error)
    throw new Error(error.message)
  }

  // 2. DATA-01: Insertar milestones y custom URLs de forma atómica vía RPC.
  // Si algún hijo falla al insertarse, la transacción de la RPC revierte y el
  // error se propaga (throw) → la mutación entra en onError. No dejamos que un
  // fallo secundario se trague con console.error.
  const milestoneRows = (product.milestones && product.milestones.length > 0)
    ? buildMilestoneRows(product.milestones, newId, now)
    : []
  const customUrlRows = (product.customUrls && product.customUrls.length > 0)
    ? buildCustomUrlRows(product.customUrls, newId)
    : []
  // Fase 2: el checklist de etapas del producto nuevo (el backfill SQL sólo
  // cubre los productos que ya existían).
  const stageRows = (product.stages && product.stages.length > 0)
    ? buildStageRows(product.stages, newId)
    : []

  if (milestoneRows.length > 0 || customUrlRows.length > 0 || stageRows.length > 0) {
    await replaceProductChildren(newId, milestoneRows, customUrlRows, stageRows)
  }

  return fetchProduct(data.id)
}

/**
 * Hook to create a new product with optimistic updates (Sprint 5.1)
 */
export function useCreateProduct() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: createProduct,
    onMutate: async (newProduct) => {
      // ✅ OPTIMISTIC: Cancel any outgoing refetches to prevent race conditions
      await queryClient.cancelQueries({ queryKey: productKeys.all })

      // DATA-02: snapshot de TODAS las listas reales (['products','list',...]).
      // getQueryData(productKeys.all) devolvía siempre undefined (no hace
      // prefix-match), así que el rollback nunca revertía. Guardamos cada
      // [queryKey, data] para restaurar exactamente en onError.
      const previousLists = queryClient.getQueriesData<Product[]>({
        queryKey: productKeys.lists(),
      })

      // Optimistically create temporary product with temp ID
      const tempProduct: Product = {
        ...newProduct,
        id: `temp-${Date.now()}`,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as Product

      // Optimistically update the cache
      queryClient.setQueriesData<Product[]>(
        { queryKey: productKeys.lists() },
        (old) => {
          if (!old) return [tempProduct]
          return [tempProduct, ...old]
        }
      )

      return { previousLists }
    },
    onSuccess: async (newProduct) => {
      // Invalidate triggers automatic refetch to sync with server
      await queryClient.invalidateQueries({ queryKey: productKeys.all })

      logAuditEventFromClient({
        action: 'PRODUCT_CREATED',
        resourceType: 'product',
        resourceId: newProduct.id,
        metadata: { name: newProduct.name, operator: newProduct.operator, country: newProduct.country },
      })

      toast({
        title: '✓ Producto creado',
        description: 'El producto se ha creado exitosamente',
        variant: 'success',
      })
    },
    onError: (error: Error, newProduct, context) => {
      // ❌ DATA-02: Rollback restaurando cada lista en su key exacta.
      if (context?.previousLists) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data)
        }
      }

      console.error('Error creating product:', error)
      toast({
        title: '✕ Error al crear',
        description: error.message || 'No se pudo crear el producto. Intenta nuevamente.',
        variant: 'destructive',
      })
    },
    onSettled: () => {
      // Always refetch after error or success to ensure sync
      queryClient.invalidateQueries({ queryKey: productKeys.all })
    },
  })
}

/**
 * Update an existing product
 */
async function updateProduct({ id, ...updates }: UpdateProductInput): Promise<Product> {
  const supabase = createClient()
  const updateData: Record<string, unknown> = {}

  if (updates.name !== undefined) updateData.name = updates.name
  // operator/country/language: columnas NOT NULL text → '' cuando vienen vacías.
  if (updates.operator !== undefined) updateData.operator = updates.operator ?? ''
  if (updates.country !== undefined) updateData.country = updates.country ?? ''
  if (updates.language !== undefined) updateData.language = updates.language ?? ''
  // client: columna nullable → '' o undefined se normaliza a null.
  if (updates.client !== undefined) updateData.client = updates.client || null
  if (updates.startDate !== undefined) updateData.start_date = toDateOnly(updates.startDate)
  if (updates.endDate !== undefined) updateData.end_date = toDateOnly(updates.endDate)
  // Normalize URL fields: empty strings → null
  if (updates.productiveUrl !== undefined) updateData.productive_url = updates.productiveUrl || null
  if (updates.vercelDemoUrl !== undefined) updateData.vercel_demo_url = updates.vercelDemoUrl || null
  if (updates.wpContentProdUrl !== undefined) updateData.wp_content_prod_url = updates.wpContentProdUrl || null
  if (updates.chatbotUrl !== undefined) updateData.chatbot_url = updates.chatbotUrl || null
  if (updates.comments !== undefined) updateData.comments = updates.comments
  if (updates.cardColor !== undefined) updateData.card_color = updates.cardColor
  if (updates.status !== undefined) updateData.status = updates.status
  if (updates.productTypeId !== undefined) updateData.product_type_id = updates.productTypeId || null
  if (updates.updatedById !== undefined) updateData.updated_by_id = updates.updatedById

  // Always update the updated_at timestamp
  const now = new Date().toISOString()
  updateData.updated_at = now

  // Skip session check - RLS will handle permissions
  // (getSession() was causing intermittent hangs)

  const { data: updatedData, error } = await supabase
    .from('products')
    .update(updateData)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    console.error('Error updating product:', error)
    throw new Error(error.message)
  }

  // 2. DATA-01: Reemplazar milestones y/o custom URLs de forma atómica vía RPC.
  // Se pasa null para el conjunto que NO viene en el update (la RPC lo deja
  // intacto) y el array (posiblemente vacío) para el que sí viene. El
  // delete+insert ocurre en una única transacción de Postgres; cualquier fallo
  // se propaga (throw) → onError + rollback. Antes, un insert fallido dejaba el
  // producto sin hijos de forma permanente y reportaba éxito.
  const milestoneRows = updates.milestones !== undefined
    ? buildMilestoneRows(updates.milestones, id, now, true)
    : null
  const customUrlRows = updates.customUrls !== undefined
    ? buildCustomUrlRows(updates.customUrls, id, true)
    : null
  // Fase 2: se preservan los ids para que la RPC pueda conservar el avance
  // (completed/completed_at/completed_by_id) de las etapas que siguen existiendo.
  const stageRows = updates.stages !== undefined
    ? buildStageRows(updates.stages, id, { preserveIds: true })
    : null

  if (milestoneRows !== null || customUrlRows !== null || stageRows !== null) {
    await replaceProductChildren(id, milestoneRows, customUrlRows, stageRows)
  }

  return fetchProduct(id)
}

/**
 * Hook to update an existing product with optimistic updates (Sprint 5.1)
 */
export function useUpdateProduct() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: updateProduct,
    onMutate: async (updatedProduct) => {
      // ✅ OPTIMISTIC: Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: productKeys.all })

      // DATA-02: snapshot de TODAS las listas reales + el detalle, con sus keys
      // exactas, para poder revertir en onError.
      const previousLists = queryClient.getQueriesData<Product[]>({
        queryKey: productKeys.lists(),
      })
      const previousProduct = queryClient.getQueryData<Product>(productKeys.detail(updatedProduct.id))

      // Save the previous status BEFORE optimistic update (for email detection)
      // Try detail cache first, then list cache
      let previousStatus = previousProduct?.status

      if (!previousStatus) {
        // If not in detail cache, try to find in lists cache
        const listQueries = queryClient.getQueriesData<Product[]>({
          queryKey: productKeys.lists(),
        })
        for (const [, data] of listQueries) {
          const product = data?.find((p) => p.id === updatedProduct.id)
          if (product) {
            previousStatus = product.status
            break
          }
        }
      }

      // Optimistically update the cache
      queryClient.setQueriesData<Product[]>(
        { queryKey: productKeys.lists() },
        (old) => {
          if (!old) return old
          return old.map((p) =>
            p.id === updatedProduct.id
              ? // Cast: el payload trae las etapas en formato liviano
                // (ProductStageInput); el cache optimista conserva el resto.
                ({ ...p, ...updatedProduct, updatedAt: new Date() } as Product)
              : p
          )
        }
      )

      // Also update detail cache if exists
      if (previousProduct) {
        queryClient.setQueryData(
          productKeys.detail(updatedProduct.id),
          { ...previousProduct, ...updatedProduct, updatedAt: new Date() }
        )
      }

      return { previousLists, previousProduct, previousStatus }
    },
    onSuccess: async (data, variables, context) => {
      // Update specific product in cache with server response
      queryClient.setQueryData(productKeys.detail(data.id), data)

      // Detect if status changed to LIVE using the PREVIOUS status from onMutate
      const statusChangedToLive =
        variables.status === 'LIVE' &&
        context?.previousStatus !== 'LIVE'

      if (statusChangedToLive) {
        // Send product LIVE notification via API route (fire-and-forget)
        // SEC-04: el servidor lee los datos del producto desde la BD por id;
        // no confiamos en el contenido del body para armar el email.
        fetch('/api/emails/send-product-live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: data.id,
          }),
        }).catch(error => {
          console.error('Failed to send product LIVE emails:', error)
          // Don't throw - product update was successful
        })
      }

      logAuditEventFromClient({
        action: 'PRODUCT_UPDATED',
        resourceType: 'product',
        resourceId: data.id,
        metadata: { name: data.name, changedFields: Object.keys(variables).filter((k) => k !== 'id') },
      })

      toast({
        title: '✓ Producto actualizado',
        description: 'Los cambios se han guardado exitosamente',
        variant: 'success',
      })
    },
    onError: (error: Error, updatedProduct, context) => {
      // ❌ DATA-02: Rollback restaurando cada lista en su key exacta + el detalle.
      if (context?.previousLists) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data)
        }
      }
      if (context?.previousProduct) {
        queryClient.setQueryData(
          productKeys.detail(updatedProduct.id),
          context.previousProduct
        )
      }

      console.error('Error updating product:', error)
      toast({
        title: '✕ Error al actualizar',
        description: error.message || 'No se pudo actualizar el producto. Intenta nuevamente.',
        variant: 'destructive',
      })
    },
    onSettled: () => {
      // Always refetch to ensure sync
      queryClient.invalidateQueries({ queryKey: productKeys.all })
    },
  })
}

/**
 * Delete a product
 */
async function deleteProduct(id: string): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', id)

  if (error) {
    console.error('Error deleting product:', error)
    throw new Error(error.message)
  }
}

/**
 * Hook to delete a product with optimistic updates (Sprint 5.1)
 */
export function useDeleteProduct() {
  const queryClient = useQueryClient()
  const { toast } = useToast()

  return useMutation({
    mutationFn: deleteProduct,
    onMutate: async (productId) => {
      // ✅ OPTIMISTIC: Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: productKeys.all })

      // DATA-02: snapshot de TODAS las listas reales con sus keys exactas, para
      // revertir el borrado optimista en onError.
      const previousLists = queryClient.getQueriesData<Product[]>({ queryKey: productKeys.lists() })

      // Capture product name before removing from cache (for audit log)
      let deletedProductName: string | undefined
      for (const [, data] of previousLists) {
        const found = data?.find((p) => p.id === productId)
        if (found) { deletedProductName = found.name; break }
      }

      // Optimistically remove the product from cache
      queryClient.setQueriesData<Product[]>(
        { queryKey: productKeys.lists() },
        (old) => {
          if (!old) return old
          return old.filter((p) => p.id !== productId)
        }
      )

      // Also remove from detail cache
      queryClient.removeQueries({ queryKey: productKeys.detail(productId) })

      return { previousLists, deletedProductName }
    },
    onSuccess: (_, productId, context) => {
      logAuditEventFromClient({
        action: 'PRODUCT_DELETED',
        resourceType: 'product',
        resourceId: productId,
        metadata: { name: context?.deletedProductName },
      })

      toast({
        title: '✓ Producto eliminado',
        description: 'El producto se ha eliminado exitosamente',
        variant: 'success',
      })
    },
    onError: (error: Error, productId, context) => {
      // ❌ DATA-02: Rollback restaurando cada lista en su key exacta.
      if (context?.previousLists) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data)
        }
      }

      console.error('Error deleting product:', error)
      toast({
        title: '✕ Error al eliminar',
        description: error.message || 'No se pudo eliminar el producto. Intenta nuevamente.',
        variant: 'destructive',
      })
    },
    onSettled: () => {
      // Always refetch to ensure sync
      queryClient.invalidateQueries({ queryKey: productKeys.all })
    },
  })
}
