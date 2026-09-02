/**
 * CSRF Protection Helpers
 *
 * Verifies that the request originates from the same host, blocking
 * cross-origin form submissions and scripted cross-site requests.
 *
 * Supabase Auth uses HttpOnly cookies, so SameSite=Lax already
 * blocks most CSRF vectors. This extra Origin/Referer check adds a
 * defence-in-depth layer for our most sensitive mutation routes.
 */

import { NextRequest } from 'next/server'

/**
 * Orígenes permitidos: `NEXT_PUBLIC_APP_URL` (el canónico, usado para armar
 * links en mails) más cualquier alias extra en `NEXT_PUBLIC_EXTRA_ORIGINS`
 * (separados por coma) — p. ej. un dominio propio agregado en Vercel además
 * del `.vercel.app` por defecto.
 */
function getAllowedOrigins(): string[] {
  const urls = [
    process.env.NEXT_PUBLIC_APP_URL,
    ...(process.env.NEXT_PUBLIC_EXTRA_ORIGINS?.split(',') ?? []),
  ]

  return urls
    .map((u) => u?.trim())
    .filter((u): u is string => !!u)
    .map((u) => {
      try {
        return new URL(u).origin
      } catch {
        return null
      }
    })
    .filter((o): o is string => !!o)
}

/**
 * Check whether the request's Origin or Referer header matches one of the
 * app's expected origins. Returns true if the request is safe to process.
 *
 * Skips the check when no origin is configured (local dev without env).
 */
export function isSameOrigin(request: NextRequest): boolean {
  const allowedOrigins = getAllowedOrigins()
  if (allowedOrigins.length === 0) {
    // Can't validate without a known origin — allow in dev but warn
    console.warn('[CSRF] NEXT_PUBLIC_APP_URL is not set; skipping origin check')
    return true
  }

  const origin = request.headers.get('origin')
  if (origin) {
    return allowedOrigins.includes(origin)
  }

  // Some browsers omit Origin on same-origin navigations; fall back to Referer
  const referer = request.headers.get('referer')
  if (referer) {
    try {
      return allowedOrigins.includes(new URL(referer).origin)
    } catch {
      return false
    }
  }

  // No origin/referer present — allow (server-side calls, Postman, curl)
  // This is acceptable because Supabase session cookies are HttpOnly + SameSite=Lax
  return true
}

/**
 * Build a standard 403 CSRF rejection response body.
 */
export function csrfRejected() {
  return { error: 'Solicitud rechazada: origen inválido', status: 403 } as const
}
