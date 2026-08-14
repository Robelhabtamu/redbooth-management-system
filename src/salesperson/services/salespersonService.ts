import { FunctionsHttpError, type PostgrestError } from '@supabase/supabase-js'
import { getVerifiedSession, SessionUnavailableError } from '../../auth/sessionManager'
import { getSupabaseClient } from '../../lib/supabase/client'
import { getRedBoothBusinessDate } from '../../shared/utils/businessDate'
import type {
  BoothAssignment,
  BusinessDay,
  DayTotals,
  PaymentMethod,
  ProofResult,
  SaleTransaction,
  SalesDayContext,
  TransactionType,
} from '../types'

const supabase = () => getSupabaseClient()

function friendlyError(error: PostgrestError | Error | null, fallback: string) {
  if (!error) return fallback
  const message = error.message.toLowerCase()
  if (message.includes('failed to fetch') || message.includes('networkerror') || message.includes('load failed')) return 'Network connection unavailable.'
  if ('code' in error && (error.code === '42501' || message.includes('permission denied'))) return 'You do not have permission to perform this action.'
  if (message.includes('jwt') || message.includes('session')) return 'Your session has expired. Please sign in again.'
  if (message.includes('already been closed')) return "Today's business day has already been closed."
  if (message.includes('already exists') || ('code' in error && error.code === '23505')) return "Today's business day is already open."
  if (message.includes('business day') && message.includes('not found')) return 'No open business day is available.'
  return fallback
}

function numberValue(value: unknown) {
  return typeof value === 'number' ? value : Number(value ?? 0)
}

function normalizeTotals(row: Record<string, unknown>): DayTotals {
  return {
    total_transactions: numberValue(row.total_transactions),
    sold_print_count: numberValue(row.sold_print_count),
    revenue_total: numberValue(row.revenue_total),
    revenue_by_payment_method: (row.revenue_by_payment_method ?? {}) as Record<string, number>,
    total_added_paper: numberValue(row.total_added_paper),
    total_faulty_paper: numberValue(row.total_faulty_paper),
    expected_remaining_paper: numberValue(row.expected_remaining_paper),
    paper_difference: row.paper_difference === null ? null : numberValue(row.paper_difference),
    expected_revenue: numberValue(row.expected_revenue),
    recorded_revenue: numberValue(row.recorded_revenue),
    revenue_difference: numberValue(row.revenue_difference),
    fully_balanced: Boolean(row.fully_balanced),
  }
}

async function getAssignments(userId: string): Promise<BoothAssignment[]> {
  const today = getRedBoothBusinessDate()
  const { data: assignmentRows, error } = await supabase()
    .from('booth_assignments')
    .select('booth_id')
    .eq('salesperson_id', userId)
    .eq('active', true)
    .lte('start_date', today)
    .or(`end_date.is.null,end_date.gte.${today}`)

  if (error) throw new Error(friendlyError(error, 'Assigned booths could not be loaded.'))
  const boothIds = (assignmentRows ?? []).map((row) => String(row.booth_id))
  if (boothIds.length === 0) return []

  const { data: boothRows, error: boothError } = await supabase()
    .from('booths')
    .select('id, name, code, location_id')
    .in('id', boothIds)
    .eq('status', 'ACTIVE')
  if (boothError) throw new Error(friendlyError(boothError, 'Assigned booth details could not be loaded.'))

  const locationIds = [...new Set((boothRows ?? []).map((row) => String(row.location_id)))]
  const { data: locationRows, error: locationError } = await supabase()
    .from('locations')
    .select('id, name')
    .in('id', locationIds)
  if (locationError) throw new Error(friendlyError(locationError, 'Booth location could not be loaded.'))
  const locations = new Map((locationRows ?? []).map((row) => [String(row.id), String(row.name)]))

  return (boothRows ?? []).map((row) => ({
    boothId: String(row.id),
    boothName: String(row.name),
    boothCode: String(row.code),
    locationName: locations.get(String(row.location_id)) ?? 'Location unavailable',
  }))
}

export async function getSalesDayContext(userId: string): Promise<SalesDayContext> {
  const assignments = await getAssignments(userId)
  // OPEN is the operational source of truth. Do not constrain it with the
  // OPEN is queried without a date constraint so an in-progress day remains
  // recoverable. Closed-day fallback uses the shared Addis Ababa business date.
  const { data: openDayData, error: openDayError } = await supabase()
    .from('business_days')
    .select('*')
    .eq('salesperson_id', userId)
    .eq('status', 'OPEN')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (openDayError) throw new Error(friendlyError(openDayError, 'The open business day could not be loaded.'))

  let dayData = openDayData
  if (!dayData) {
    // Preserve the existing closed-day result UI when there is no active day.
    const { data: todayData, error: todayError } = await supabase()
      .from('business_days')
      .select('*')
      .eq('salesperson_id', userId)
      .eq('business_date', getRedBoothBusinessDate())
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (todayError) throw new Error(friendlyError(todayError, "Today's business day could not be loaded."))
    dayData = todayData
  }

  const day = dayData ? dayData as BusinessDay : null
  const totals = day ? await getDayTotals(day.id) : null
  return { assignments, day, totals }
}

export async function getDayTotals(businessDayId: string): Promise<DayTotals> {
  const { data, error } = await supabase().rpc('business_day_totals', { p_business_day_id: businessDayId })
  if (error) throw new Error(friendlyError(error, 'Business-day totals could not be loaded.'))
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Business-day totals are unavailable.')
  return normalizeTotals(row as Record<string, unknown>)
}

export async function startBusinessDay(boothId: string, startingPaper: number): Promise<BusinessDay> {
  const { data, error } = await supabase().rpc('start_business_day', {
    p_booth_id: boothId,
    p_starting_paper: startingPaper,
  })
  if (error) throw new Error(friendlyError(error, 'The business day could not be started.'))
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('The day was started, but its record was not returned. Reloading may recover it.')
  return row as BusinessDay
}

export async function getCurrentPrintPrice(): Promise<number> {
  const { data, error } = await supabase().rpc('current_print_price')
  if (error) throw new Error(friendlyError(error, 'The current print price could not be loaded.'))
  return numberValue(data)
}

export async function getPaymentMethods(): Promise<PaymentMethod[]> {
  const { data, error } = await supabase()
    .from('payment_methods')
    .select('code, display_name, requires_proof')
    .eq('active', true)
    .order('sort_order')
  if (error) throw new Error(friendlyError(error, 'Payment methods could not be loaded.'))
  return (data ?? []) as PaymentMethod[]
}

export async function createSale(input: {
  businessDayId: string
  transactionType: TransactionType
  quantity: number
  paymentMethod: string
  clientOperationId?: string
  clientCreatedAt?: string
}): Promise<SaleTransaction> {
  const { data, error } = await supabase().rpc('create_transaction', {
    p_business_day_id: input.businessDayId,
    p_transaction_type: input.transactionType,
    p_quantity: input.quantity,
    p_payment_method: input.paymentMethod,
    p_client_operation_id: input.clientOperationId ?? crypto.randomUUID(),
    p_client_created_at: input.clientCreatedAt ?? new Date().toISOString(),
  })
  if (error) throw new Error(friendlyError(error, 'The transaction could not be saved. Please try again.'))
  return data as SaleTransaction
}

function safeExtension(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  return extension && /^[a-z0-9]{1,8}$/.test(extension) ? extension : 'jpg'
}

function proofUploadError(error: { message: string; statusCode?: string | number }) {
  const message = error.message.toLowerCase()
  if (message.includes('mime') || message.includes('content type')) return 'This image format is not supported. Use JPEG, PNG, WebP, HEIC, or HEIF.'
  if (message.includes('maximum') || message.includes('too large') || String(error.statusCode) === '413') return 'The verification image is larger than the 10 MB limit.'
  if (message.includes('row-level security') || message.includes('unauthorized') || String(error.statusCode) === '403') return 'The sale was recorded, but your account could not upload its verification image.'
  if (message.includes('jwt') || String(error.statusCode) === '401') return 'Your session expired before the verification image uploaded. Sign in and retry.'
  if (message.includes('fetch') || message.includes('network')) return 'Sale recorded, but the verification image is waiting for a stable connection.'
  return 'Sale recorded, but the verification image could not be uploaded. Please retry.'
}

async function proofSessionError(error: unknown) {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json() as { code?: string; error?: string }
      if (body.code === 'USER_JWT_INVALID' || body.code === 'AUTHORIZATION_MISSING') return 'Your session expired before the verification image uploaded. Sign in and retry.'
      if (body.code === 'PROFILE_NOT_FOUND') return 'Sale recorded, but your salesperson profile is missing.'
      if (body.code === 'ACTIVE_PROFILE_REQUIRED') return 'Sale recorded, but your salesperson account is not active.'
      if (body.code === 'TRANSACTION_ACCESS_DENIED') return 'Sale recorded, but this account is not allowed to attach its verification image.'
      if (body.code === 'TRANSACTION_NOT_FOUND') return 'Sale recorded, but the transaction could not be found for verification.'
      if (body.error) return `Sale recorded, but image upload could not start: ${body.error}`
    } catch {
      // Fall through to the safe generic message when the response is not JSON.
    }
  }
  return 'Sale recorded, but a secure image upload could not be prepared. Please retry.'
}

function isUnauthorizedFunctionError(error: unknown) {
  return error instanceof FunctionsHttpError && error.context.status === 401
}

async function createProofUploadSession(transactionId: string, clientOperationId: string, fileSize: number) {
  let session = await getVerifiedSession()
  let result = await supabase().functions.invoke('create-proof-upload', {
    body: { transactionId, clientOperationId, fileSize },
    headers: { Authorization: `Bearer ${session.access_token}` },
  })

  if (isUnauthorizedFunctionError(result.error)) {
    session = await getVerifiedSession(true)
    result = await supabase().functions.invoke('create-proof-upload', {
      body: { transactionId, clientOperationId, fileSize },
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
  }
  return result
}

export async function attachTransactionProof(
  transactionId: string,
  _userId: string,
  file?: File,
  pendingStoragePath?: string,
  clientOperationId: string = crypto.randomUUID(),
): Promise<ProofResult> {
  if (!file && !pendingStoragePath) return { verified: false, error: 'Choose a verification image.' }
  const storagePath = pendingStoragePath ?? `${transactionId}/${clientOperationId}.jpg`
  if (pendingStoragePath) {
    const { error: existingError } = await supabase().rpc('finalize_transaction_proof', { p_transaction_id: transactionId, p_storage_path: storagePath, p_client_operation_id: clientOperationId })
    if (!existingError) return { verified: true }
  }
  if (!file) return { verified: false, error: 'The local verification image is unavailable.', pendingStoragePath: storagePath }
  let uploadSession: { path?: string; token?: string } | null = null
  let sessionError: unknown = null
  try {
    const result = await createProofUploadSession(transactionId, clientOperationId, file.size)
    uploadSession = result.data as { path?: string; token?: string } | null
    sessionError = result.error
  } catch (error) {
    if (error instanceof SessionUnavailableError) return { verified: false, error: error.message }
    return { verified: false, error: 'Sale recorded, but the secure upload service could not be reached. Please retry.' }
  }
  if (sessionError) return { verified: false, error: await proofSessionError(sessionError) }
  if (!uploadSession?.path || !uploadSession?.token) return { verified: false, error: 'Sale recorded, but the upload service returned an incomplete response. Please retry.' }
  const { error: uploadError } = await supabase().storage.from('transaction-proofs').uploadToSignedUrl(uploadSession.path, uploadSession.token, file, { contentType: 'image/jpeg', cacheControl: '3600' })
  if (uploadError) return { verified: false, error: proofUploadError(uploadError) }
  const { error: finalizeError } = await supabase().rpc('finalize_transaction_proof', { p_transaction_id: transactionId, p_storage_path: uploadSession.path, p_client_operation_id: clientOperationId })
  if (finalizeError) return { verified: false, error: 'Proof uploaded securely, but verification could not be finalized. Retry to finish.', pendingStoragePath: uploadSession.path }
  return { verified: true }
}

export async function getTodayTransactions(businessDayId: string): Promise<SaleTransaction[]> {
  const { data, error } = await supabase()
    .from('transactions')
    .select('id, transaction_number, business_day_id, transaction_type, quantity, price_per_print, total_amount, payment_method, status, created_at')
    .eq('business_day_id', businessDayId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(friendlyError(error, "Today's transactions could not be loaded."))

  const transactions = (data ?? []) as SaleTransaction[]
  if (transactions.length === 0) return []
  const [{ data: proofs, error: proofError }, { data: methods, error: methodError }] = await Promise.all([supabase()
    .from('transaction_proofs')
    .select('transaction_id')
    .in('transaction_id', transactions.map((transaction) => transaction.id)), supabase().from('payment_methods').select('code, requires_proof').eq('active', true)])
  if (proofError || methodError) throw new Error(friendlyError(proofError ?? methodError, 'Transaction verification status could not be loaded.'))
  const verifiedIds = new Set((proofs ?? []).map((proof) => String(proof.transaction_id)))
  const proofRules = new Map((methods ?? []).map((item) => [String(item.code), Boolean(item.requires_proof)]))
  return transactions.map((transaction) => ({ ...transaction, verified: verifiedIds.has(transaction.id), payment_requires_proof: proofRules.get(transaction.payment_method) ?? false }))
}

async function uploadPaperProof(businessDayId: string, file: File) {
  const storagePath = `${businessDayId}/${crypto.randomUUID()}.${safeExtension(file)}`
  const { error } = await supabase().storage.from('paper-proofs').upload(storagePath, file, { cacheControl: '3600', upsert: false })
  if (error) throw new Error('The paper verification photo could not be uploaded.')
  return storagePath
}

export async function addPaper(userId: string, businessDayId: string, quantity: number, proof?: File) {
  const storagePath = proof ? await uploadPaperProof(businessDayId, proof) : null
  const { error } = await supabase().from('paper_movements').insert({
    business_day_id: businessDayId,
    movement_type: 'ADDITION',
    quantity,
    storage_path: storagePath,
    created_by: userId,
  })
  if (error) throw new Error(friendlyError(error, 'The paper addition could not be saved.'))
}

export async function recordFaultyPaper(input: {
  userId: string
  businessDayId: string
  quantity: number
  reason: string
  notes?: string
  proof?: File
}) {
  const storagePath = input.proof ? await uploadPaperProof(input.businessDayId, input.proof) : null
  const { error } = await supabase().from('faulty_paper_records').insert({
    business_day_id: input.businessDayId,
    quantity: input.quantity,
    reason: input.reason.trim(),
    notes: input.notes?.trim() || null,
    storage_path: storagePath,
    created_by: input.userId,
  })
  if (error) throw new Error(friendlyError(error, 'The faulty paper record could not be saved.'))
}

export async function closeBusinessDay(
  businessDayId: string,
  actualRemainingPaper: number,
  closingNotes?: string,
): Promise<BusinessDay> {
  const { data, error } = await supabase().rpc('close_business_day', {
    p_business_day_id: businessDayId,
    p_actual_remaining_paper: actualRemainingPaper,
    p_closing_notes: closingNotes?.trim() || null,
  })
  if (error) throw new Error(friendlyError(error, 'The business day could not be closed.'))
  return data as BusinessDay
}
