import { createClient } from 'npm:@supabase/supabase-js@2.55.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return reply({ code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anon || !serviceRole) {
    console.error('[create-proof-upload] server configuration missing')
    return reply({ code: 'SERVER_CONFIGURATION_ERROR', error: 'Server configuration is incomplete.' }, 500)
  }

  const match = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)
  if (!match) return reply({ code: 'AUTHORIZATION_MISSING', error: 'A signed-in user session is required.' }, 401)

  const token = match[1].trim()
  const caller = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const service = createClient(url, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: userData, error: userError } = await caller.auth.getUser(token)
  if (userError || !userData.user) {
    console.warn('[create-proof-upload] caller JWT rejected')
    return reply({ code: 'USER_JWT_INVALID', error: 'The signed-in session is invalid or expired.' }, 401)
  }

  const callerId = userData.user.id
  const { data: profile, error: profileError } = await service
    .from('profiles')
    .select('role,status')
    .eq('id', callerId)
    .maybeSingle()
  if (profileError) {
    console.error('[create-proof-upload] profile lookup failed', { caller_user_id: callerId, code: profileError.code })
    return reply({ code: 'PROFILE_LOOKUP_FAILED', error: 'The caller profile could not be verified.' }, 500)
  }
  if (!profile) return reply({ code: 'PROFILE_NOT_FOUND', error: 'The signed-in user has no profile.' }, 403)
  if (profile.status !== 'ACTIVE') return reply({ code: 'ACTIVE_PROFILE_REQUIRED', error: 'An active account is required.' }, 403)

  let input: { transactionId?: unknown; clientOperationId?: unknown; fileSize?: unknown }
  try {
    input = await request.json()
  } catch {
    return reply({ code: 'INVALID_REQUEST', error: 'Invalid request.' }, 400)
  }

  const transactionId = typeof input.transactionId === 'string' ? input.transactionId : ''
  const clientOperationId = typeof input.clientOperationId === 'string' ? input.clientOperationId : ''
  const fileSize = Number(input.fileSize)
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  if (!uuid.test(transactionId) || !uuid.test(clientOperationId) || !Number.isFinite(fileSize) || fileSize <= 0 || fileSize > 10 * 1024 * 1024) {
    return reply({ code: 'INVALID_UPLOAD_REQUEST', error: 'Valid transaction, operation ID, and image size up to 10 MB are required.' }, 400)
  }

  const { data: transaction, error: transactionError } = await service
    .from('transactions')
    .select('id,salesperson_id,status')
    .eq('id', transactionId)
    .maybeSingle()
  if (transactionError) {
    console.error('[create-proof-upload] transaction lookup failed', { caller_user_id: callerId, transaction_id: transactionId, code: transactionError.code })
    return reply({ code: 'TRANSACTION_LOOKUP_FAILED', error: 'The transaction could not be verified.' }, 500)
  }
  if (!transaction) return reply({ code: 'TRANSACTION_NOT_FOUND', error: 'The transaction was not found.' }, 404)
  if (profile.role !== 'ADMIN' && transaction.salesperson_id !== callerId) {
    return reply({ code: 'TRANSACTION_ACCESS_DENIED', error: 'This transaction does not belong to the signed-in user.' }, 403)
  }
  if (transaction.status !== 'COMPLETED') {
    return reply({ code: 'TRANSACTION_NOT_COMPLETED', error: 'Proofs can only be attached to completed transactions.' }, 409)
  }

  const path = `${transactionId}/${clientOperationId}.jpg`
  const { data, error } = await service.storage.from('transaction-proofs').createSignedUploadUrl(path, { upsert: false })
  if (error || !data) {
    console.error('[create-proof-upload] signed URL creation failed', { caller_user_id: callerId, transaction_id: transactionId, message: error?.message ?? 'No upload data returned' })
    return reply({ code: 'SIGNED_UPLOAD_FAILED', error: 'A secure proof upload could not be prepared.' }, 500)
  }

  console.log('[create-proof-upload] upload authorized', { caller_user_id: callerId, transaction_id: transactionId })
  return reply({ path: data.path, token: data.token })
})
