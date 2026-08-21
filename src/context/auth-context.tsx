'use client'

import { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { User as SupabaseUser, AuthChangeEvent, Session } from '@supabase/supabase-js'
import type { User } from '@/lib/types'
import type { DbUser } from '@/types/database'
import { getQueryClient } from '@/lib/react-query/client'
import { getErrorMessage, logError } from '@/lib/errors/error-handler'

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<{ error: Error | null }>
  signup: (
    email: string,
    password: string,
    metadata: {
      firstName: string
      lastName: string
      role: string
      avatarUrl?: string
    }
  ) => Promise<{ error: Error | null }>
  logout: () => Promise<void>
  updateUser: (updates: Partial<User>) => Promise<{ error: Error | null }>
  resetPassword: (email: string) => Promise<{ error: Error | null }>
  updatePassword: (currentPassword: string, newPassword: string) => Promise<{ error: Error | null }>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

// Key used for cross-tab logout sync
const AUTH_SYNC_KEY = 'rp-auth-sync'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const isUpdatingPassword = useRef(false)
  const loadingRef = useRef(true)
  const eventSeqRef = useRef(0)
  const loadedAuthUserIdRef = useRef<string | null>(null)
  const router = useRouter()

  const setLoadingState = (value: boolean) => {
    loadingRef.current = value
    setLoading(value)
  }

  // Transform Supabase user to app User
  const transformUser = (supabaseUser: SupabaseUser, dbUser?: DbUser): User => {
    return {
      id: dbUser?.id || supabaseUser.id,
      name:
        dbUser?.first_name && dbUser?.last_name
          ? `${dbUser.first_name} ${dbUser.last_name}`
          : supabaseUser.email || '',
      email: supabaseUser.email || '',
      role: dbUser?.role || supabaseUser.user_metadata?.role || 'USER',
      avatarUrl: dbUser?.avatar_url || supabaseUser.user_metadata?.avatar_url,
      authUserId: supabaseUser.id,
    }
  }

  // Fetch user from database with retry logic for trigger latency
  const fetchUserData = async (
    supabaseUser: SupabaseUser,
    retryCount = 0
  ): Promise<User> => {
    if (isUpdatingPassword.current) {
      return transformUser(supabaseUser)
    }

    const MAX_RETRIES = 4
    const RETRY_DELAYS = [300, 600, 1200, 2000]

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('auth_user_id', supabaseUser.id)
      .single()

    if (error) {
      if (isUpdatingPassword.current) {
        return transformUser(supabaseUser)
      }

      if (
        (error.code === 'PGRST116' || error.message?.includes('0 rows')) &&
        retryCount < MAX_RETRIES
      ) {
        const delay = RETRY_DELAYS[retryCount]
        await new Promise(resolve => setTimeout(resolve, delay))
        return fetchUserData(supabaseUser, retryCount + 1)
      }

      if (error.code === 'PGRST116' || error.message?.includes('0 rows')) {
        // 0 filas puede ser RLS con token expirado/en refresh, no solo "usuario borrado".
        // NUNCA destruir la sesión desde acá: degradar al perfil del JWT y seguir.
        console.warn('[auth] users row not found after retries; using JWT fallback profile')
        return transformUser(supabaseUser)
      }

      return transformUser(supabaseUser)
    }

    return transformUser(supabaseUser, data)
  }

  // Initialize auth state
  useEffect(() => {
    // Processes auth events OUTSIDE the onAuthStateChange callback (see below).
    // ⚠️ REGLA CRÍTICA: el SDK de Supabase ejecuta el callback de onAuthStateChange
    // reteniendo su lock interno (navigator.locks). Cualquier `await supabase.*` (p.ej.
    // fetchUserData) DENTRO del callback deadlockea el cliente entero cuando el token
    // se refresca o se inicializa tras horas de inactividad. Por eso el callback solo
    // despacha vía setTimeout(0) y toda la lógica async vive acá, fuera del lock.
    // https://supabase.com/docs/reference/javascript/auth-onauthstatechange
    const handleAuthEvent = async (event: AuthChangeEvent, session: Session | null) => {
      const seq = ++eventSeqRef.current
      const isStale = () => seq !== eventSeqRef.current

      if (event === 'INITIAL_SESSION') {
        try {
          if (session?.user) {
            const userData = await fetchUserData(session.user)
            if (isStale()) return
            if (userData.role === 'BLOCKED') {
              await supabase.auth.signOut()
              setUser(null)
              router.push('/login?error=blocked')
            } else {
              loadedAuthUserIdRef.current = session.user.id
              setUser(userData)
            }
          } else {
            setUser(null)
          }
        } catch {
          // Nunca dejar loading=false && user=null con sesión válida: fallback al JWT.
          if (!isStale()) setUser(session?.user ? transformUser(session.user) : null)
        } finally {
          if (!isStale()) setLoadingState(false)
        }
        return
      }

      if (event === 'SIGNED_IN' && session?.user) {
        // Dedupe: si ya tenemos cargado este mismo usuario, no volver a consultar la DB
        // (evita queries redundantes en re-emisiones de SIGNED_IN por cambios de foco).
        if (loadedAuthUserIdRef.current === session.user.id) return
        try {
          const userData = await fetchUserData(session.user)
          if (isStale()) return
          if (userData.role === 'BLOCKED') {
            await supabase.auth.signOut()
            setUser(null)
            router.push('/login?error=blocked')
            return
          }
          loadedAuthUserIdRef.current = session.user.id
          setUser(userData)
        } catch {
          if (!isStale()) setUser(transformUser(session.user))
        }
      } else if (event === 'SIGNED_OUT') {
        loadedAuthUserIdRef.current = null
        getQueryClient().clear()
        setUser(null)
        router.push('/login')
      } else if (event === 'TOKEN_REFRESHED') {
        // No-op a propósito (H-04): un refresh de token no cambia perfil ni datos.
        // Las próximas queries usan el token nuevo automáticamente; no hace falta
        // re-consultar public.users ni invalidar React Query.
      }
    }

    // Safety timeout: si auth no resuelve en 8s, intentar recuperación directa
    // en vez de simplemente rendirse. Invariante: nunca loading=false && user=null
    // con cookies de sesión válidas — o hay usuario (aunque sea el fallback del JWT),
    // o hay redirect a /login.
    const safetyTimeout = setTimeout(async () => {
      if (!loadingRef.current) return
      console.warn('[auth] auth init timed out; attempting direct session recovery')
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.user) {
          setUser(transformUser(session.user))
          void handleAuthEvent('SIGNED_IN', session)
        } else {
          router.replace('/login')
        }
      } catch {
        router.replace('/login')
      } finally {
        setLoadingState(false)
      }
    }, 8000)

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      // ⚠️ Nada de `await` ni llamadas a supabase.* acá dentro — ver comentario arriba.
      setTimeout(() => {
        void handleAuthEvent(event, session)
      }, 0)
    })

    // Cross-tab sync: if another tab logs out, detect via storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === AUTH_SYNC_KEY && e.newValue === 'logout') {
        loadedAuthUserIdRef.current = null
        setUser(null)
        setLoadingState(false)
        router.push('/login')
      }
    }
    window.addEventListener('storage', handleStorageChange)

    return () => {
      clearTimeout(safetyTimeout)
      subscription.unsubscribe()
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [router])

  // Login
  const login = async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error

      // No consultamos public.users acá: el evento SIGNED_IN emitido por
      // signInWithPassword ya dispara handleAuthEvent (setUser + chequeo BLOCKED),
      // evitando la query duplicada (H-05). La página de login hace un full reload
      // tras un login exitoso, que además re-dispara INITIAL_SESSION.
      if (data.user) {
        const queryClient = getQueryClient()
        queryClient.invalidateQueries()
      }

      return { error: null }
    } catch (error) {
      return { error: error as Error }
    }
  }

  // Signup
  const signup = async (
    email: string,
    password: string,
    metadata: {
      firstName: string
      lastName: string
      role: string
      avatarUrl?: string
    }
  ) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            first_name: metadata.firstName,
            last_name: metadata.lastName,
            role: metadata.role,
            avatar_url: metadata.avatarUrl,
          },
        },
      })

      if (error) throw error

      if (data.user) {
        try {
          const userData = await fetchUserData(data.user)
          setUser(userData)

          // Send welcome email (fire-and-forget)
          fetch('/api/emails/send-welcome', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email,
              firstName: metadata.firstName,
              role: metadata.role,
            }),
          })
            .then(async response => {
              const data = await response.json()
              if (!response.ok) {
                console.error('Welcome email API error:', data)
              }
            })
            .catch(error => {
              console.error('Failed to send welcome email:', error)
            })
        } catch (error) {
          throw new Error('Error al crear el usuario en la base de datos')
        }
      }

      return { error: null }
    } catch (error) {
      return { error: error as Error }
    }
  }

  // Logout
  const logout = async () => {
    const queryClient = getQueryClient()
    queryClient.clear()

    try {
      await supabase.auth.signOut()
    } catch (err) {
      console.warn('[logout] signOut failed, proceeding with local cleanup:', err)
    }
    setUser(null)
    // Signal other tabs
    try {
      localStorage.setItem(AUTH_SYNC_KEY, 'logout')
      localStorage.removeItem(AUTH_SYNC_KEY)
    } catch { /* non-fatal */ }
    router.push('/login')
  }

  // Update user - using API route
  const updateUser = async (updates: Partial<User>) => {
    try {
      if (!user) throw new Error('No user logged in')

      const response = await fetch('/api/profile/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: updates.name || user.name,
          avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl : user.avatarUrl,
        }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Error al actualizar el perfil')
      }

      setUser({
        ...user,
        name: result.data.firstName && result.data.lastName
          ? `${result.data.firstName} ${result.data.lastName}`
          : user.name,
        avatarUrl: result.data.avatarUrl || user.avatarUrl,
      })

      return { error: null }
    } catch (error) {
      return { error: error as Error }
    }
  }

  // Reset password
  const resetPassword = async (email: string) => {
    try {
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL ||
        (typeof window !== 'undefined' ? window.location.origin : '')
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${appUrl}/reset-password`,
      })

      if (error) throw error

      return { error: null }
    } catch (error) {
      return { error: error as Error }
    }
  }

  // Update password - using API route
  const updatePassword = async (currentPassword: string, newPassword: string) => {
    try {
      isUpdatingPassword.current = true

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 12000)

      const response = await fetch('/api/profile/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
        signal: controller.signal,
      }).finally(() => {
        clearTimeout(timeoutId)
      })

      const result = await response.json()

      if (!response.ok) {
        isUpdatingPassword.current = false
        return { error: new Error(result.error || 'Error al actualizar la contraseña') }
      }

      setTimeout(() => {
        isUpdatingPassword.current = false
      }, 1000)

      return { error: null }
    } catch (error: unknown) {
      isUpdatingPassword.current = false
      const errorMessage = getErrorMessage(error)
      logError('updatePassword', error, { userId: user?.id })

      if (error instanceof Error && error.name === 'AbortError') {
        return {
          error: new Error(
            'La solicitud tardó demasiado. Por favor verifica tu conexión e intenta de nuevo.'
          ),
        }
      }

      return { error: error instanceof Error ? error : new Error(errorMessage) }
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        logout,
        updateUser,
        resetPassword,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
