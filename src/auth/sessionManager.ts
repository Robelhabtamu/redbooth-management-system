import type { Session } from '@supabase/supabase-js'
import { getSupabaseClient } from '../lib/supabase/client'

const REFRESH_MARGIN_SECONDS = 90

export class SessionUnavailableError extends Error {
  constructor(message = 'Your session is no longer available. Sign in again.') {
    super(message)
    this.name = 'SessionUnavailableError'
  }
}

async function refreshCurrentSession(): Promise<Session> {
  const { data, error } = await getSupabaseClient().auth.refreshSession()
  if (error || !data.session?.access_token) throw new SessionUnavailableError()
  return data.session
}

export async function getVerifiedSession(forceRefresh = false): Promise<Session> {
  const client = getSupabaseClient()
  let session: Session | null = null

  if (!forceRefresh) {
    const { data, error } = await client.auth.getSession()
    if (error) throw new SessionUnavailableError('The saved session could not be read. Sign in again.')
    session = data.session
  }

  const expiresSoon = session?.expires_at
    ? session.expires_at <= Math.floor(Date.now() / 1000) + REFRESH_MARGIN_SECONDS
    : true
  if (!session?.access_token || forceRefresh || expiresSoon) session = await refreshCurrentSession()

  const { data: verified, error: verificationError } = await client.auth.getUser(session.access_token)
  if (!verificationError && verified.user?.id === session.user.id) return session

  if (forceRefresh) throw new SessionUnavailableError()
  const refreshed = await refreshCurrentSession()
  const { data: retry, error: retryError } = await client.auth.getUser(refreshed.access_token)
  if (retryError || !retry.user || retry.user.id !== refreshed.user.id) throw new SessionUnavailableError()
  return refreshed
}
