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
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

// Key used for cross-tab logout sync
const AUTH_SYNC_KEY = 'rp-auth-sync'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const isUpdatingPassword = useRef(false)
  const router = useRouter()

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
        await supabase.auth.signOut()
        throw new Error('Usuario eliminado del sistema o no se pudo crear correctamente. Por favor contacta al administrador.')
      }

      return transformUser(supabaseUser)
    }

    return transformUser(supabaseUser, data)
  }

  // Initialize auth state
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event: AuthChangeEvent, session: Session | null) => {
      if (event === 'INITIAL_SESSION') {
        if (session?.user) {
          try {
            const userData = await fetchUserData(session.user)
            if (userData.role === 'BLOCKED') {
              await supabase.auth.signOut()
              setUser(null)
              router.push('/login?error=blocked')
            } else {
              setUser(userData)
            }
          } catch {
            setUser(null)
          }
        } else {
          setUser(null)
        }
        setLoading(false)
        return
      }

      if (event === 'SIGNED_IN' && session?.user) {
        try {
          const userData = await fetchUserData(session.user)
          setUser(userData)
        } catch {
          setUser(null)
        }
      } else if (event === 'SIGNED_OUT') {
        getQueryClient().clear()
        setUser(null)
        router.push('/login')
      } else if (event === 'TOKEN_REFRESHED') {
        if (session?.user) {
          try {
            const userData = await fetchUserData(session.user)
            setUser(userData)
            getQueryClient().invalidateQueries()
          } catch {
            // Token refreshed but DB query failed — keep current user
          }
        }
      }
    })

    // Cross-tab sync: if another tab logs out, detect via storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === AUTH_SYNC_KEY && e.newValue === 'logout') {
        setUser(null)
        setLoading(false)
        router.push('/login')
      }
    }
    window.addEventListener('storage', handleStorageChange)

    return () => {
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

      if (data.user) {
        try {
          const userData = await fetchUserData(data.user)

          if (userData.role === 'BLOCKED') {
            await supabase.auth.signOut()
            throw new Error('Tu cuenta ha sido bloqueada. Contacta al administrador.')
          }

          setUser(userData)

          const queryClient = getQueryClient()
          queryClient.invalidateQueries()
        } catch (error) {
          throw error
        }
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
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/reset-password`,
      })

      if (error) throw error

      return { error: null }
    } catch (error) {
      return { error: error as Error }
    }
  }

  // Update password - using API route
  const updatePassword = async (newPassword: string) => {
    try {
      isUpdatingPassword.current = true

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 12000)

      const response = await fetch('/api/profile/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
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
