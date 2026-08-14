import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { LoadingState } from '../../shared/components/LoadingState'
import { QuantityControl } from '../components/QuantityControl'
import { PaymentProofPicker } from '../components/PaymentProofPicker'
import { SalesNotice } from '../components/SalesNotice'
import { useSalesDay } from '../hooks/useSalesDay'
import { attachTransactionProof, createSale, getCurrentPrintPrice, getPaymentMethods } from '../services/salespersonService'
import type { PaymentMethod, SaleTransaction, TransactionType } from '../types'
import { formatEtb, formatTime } from '../utils/format'
import { getCachedContext, putCachedContext } from '../../offline/db/offlineDb'
import { queueOfflineSale } from '../../offline/services/offlineQueueService'
import { deleteFile, getFile, putFile } from '../../offline/db/offlineDb'

export function NewSalePage() {
  const { user } = useAuth()
  const { context, loading, error } = useSalesDay()
  const [quantity, setQuantity] = useState(1)
  const [type, setType] = useState<TransactionType>('STANDARD')
  const [method, setMethod] = useState('')
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [price, setPrice] = useState<number | null>(null)
  const [proof, setProof] = useState<File | undefined>()
  const [transaction, setTransaction] = useState<SaleTransaction | null>(null)
  const [verified, setVerified] = useState(false)
  const [pendingStoragePath, setPendingStoragePath] = useState<string | undefined>()
  const [pageError, setPageError] = useState<string | null>(null)
  const [isSubmittingSale, setIsSubmittingSale] = useState(false)
  const [isRetryingProof, setIsRetryingProof] = useState(false)
  const [offlineSaved, setOfflineSaved] = useState(false)
  const submissionLock = useRef(false)
  const selectedMethod = methods.find((item) => item.code === method)
  const proofRequired = Boolean(selectedMethod?.requires_proof)
  const proofDraftId = user && context?.day ? `sale-proof-draft:${user.id}:${context.day.id}` : null

  useEffect(() => {
    if (!proofDraftId) return
    let active = true
    void getFile(proofDraftId).then((draft) => {
      if (active && draft) setProof(new File([draft.blob], draft.name, { type: draft.type }))
    })
    return () => { active = false }
  }, [proofDraftId])

  function updateProof(nextProof: File | undefined) {
    setProof(nextProof)
    if (!proofDraftId) return
    if (nextProof) void putFile({ id: proofDraftId, operationId: proofDraftId, blob: nextProof, name: nextProof.name, type: nextProof.type })
    else void deleteFile(proofDraftId)
  }

  useEffect(() => {
    void Promise.all([getCurrentPrintPrice(), getPaymentMethods()]).then(([nextPrice, nextMethods]) => {
      setPrice(nextPrice); setMethods(nextMethods); setMethod((current) => current || nextMethods[0]?.code || '')
      if(user&&context)void putCachedContext({id:'sales-context',userId:user.id,context,price:nextPrice,methods:nextMethods,cachedAt:new Date().toISOString()})
    }).catch(async(loadError)=>{const cached=await getCachedContext();if(cached&&cached.userId===user?.id){setPrice(cached.price);setMethods(cached.methods);setMethod(current=>current||cached.methods[0]?.code||'')}else setPageError(loadError instanceof Error?loadError.message:'Sale options could not be loaded.')})
  }, [user,context])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submissionLock.current || !context?.day || !user) return
    if (context.day.status !== 'OPEN') return setPageError('No open business day is available.')
    if (proofRequired && !proof) return setPageError(`Payment verification proof is required for ${selectedMethod?.display_name ?? method}.`)
    submissionLock.current = true; setIsSubmittingSale(true); setPageError(null)
    const clientOperationId=crypto.randomUUID()
    try {
      if(!navigator.onLine){if(price===null)throw new Error('A previously synchronized price is required for offline sales.');await queueOfflineSale({businessDayId:context.day.id,transactionType:type,quantity,paymentMethod:method,createdAt:new Date().toISOString(),cachedPrice:price,proofRequired,userId:user.id},proof,clientOperationId);if(proofDraftId)await deleteFile(proofDraftId);setOfflineSaved(true);return}
      const saved = await createSale({ businessDayId: context.day.id, transactionType: type, quantity, paymentMethod: method,clientOperationId,clientCreatedAt:new Date().toISOString() })
      setTransaction({ ...saved, payment_requires_proof: proofRequired })
      if (proofRequired && proof) {
        const result = await attachTransactionProof(saved.id, user.id, proof)
        setVerified(result.verified); setPendingStoragePath(result.pendingStoragePath)
        if (result.error) setPageError(result.error)
        else if (proofDraftId) await deleteFile(proofDraftId)
      } else setVerified(true)
    } catch (saleError) {
      const networkFailure=saleError instanceof TypeError||(saleError instanceof Error&&(/fetch|network connection unavailable|networkerror|load failed/i.test(saleError.message)))
      if(networkFailure&&price!==null){await queueOfflineSale({businessDayId:context.day.id,transactionType:type,quantity,paymentMethod:method,createdAt:new Date().toISOString(),cachedPrice:price,proofRequired,userId:user.id},proof,clientOperationId);if(proofDraftId)await deleteFile(proofDraftId);setOfflineSaved(true)}else setPageError(saleError instanceof Error ? saleError.message : 'The transaction could not be saved.')
    } finally {
      setIsSubmittingSale(false)
      submissionLock.current = false
    }
  }

  async function retryProof() {
    if (!transaction || !user || (!proof && !pendingStoragePath) || isRetryingProof) return
    setIsRetryingProof(true); setPageError(null)
    try {
      const result = await attachTransactionProof(transaction.id, user.id, proof, pendingStoragePath)
      setVerified(result.verified); setPendingStoragePath(result.pendingStoragePath)
      if (result.error) setPageError(result.error)
      else if (proofDraftId) await deleteFile(proofDraftId)
    } catch (proofError) {
      setPageError(proofError instanceof Error ? proofError.message : 'Verification proof could not be uploaded.')
    } finally {
      setIsRetryingProof(false)
    }
  }

  if (loading) return <LoadingState label="Preparing sale" />
  if (error) return <SalesNotice>{error}</SalesNotice>
  if (!context?.day || context.day.status !== 'OPEN') return <div className="space-y-4 pt-4"><SalesNotice tone="warning">Start a business day before recording a sale.</SalesNotice><Link to="/sales" className="block text-center font-semibold text-redbooth-600">Return home</Link></div>

  if (transaction) return (
    <div className="space-y-5 pt-5">
      <div className={`rounded-3xl border p-6 text-center ${pageError ? 'border-orange-200 bg-orange-50' : 'border-green-200 bg-green-50'}`}>
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-white text-2xl">{pageError ? '!' : '✓'}</div>
        <h1 className="mt-4 text-2xl font-bold">Sale Completed</h1>
        <p className="mt-1 text-sm text-gray-600">{transaction.transaction_number}</p>
      </div>
      <dl className="divide-y rounded-2xl border bg-white px-5 shadow-sm">
        {[['Print quantity', transaction.quantity], ['Amount', formatEtb(transaction.total_amount)], ['Payment', transaction.payment_method], ['Time', formatTime(transaction.created_at)], ['Verification', transaction.payment_requires_proof ? (verified ? 'Verified' : 'Needs attention') : 'Not required']].map(([label, value]) => <div key={label} className="flex justify-between py-3 text-sm"><dt className="text-gray-500">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
      </dl>
      {pageError && <><SalesNotice tone="warning">{pageError}</SalesNotice><button type="button" disabled={isRetryingProof} onClick={() => void retryProof()} className="min-h-12 w-full rounded-xl border border-orange-300 bg-white font-semibold text-orange-800 disabled:opacity-60">{isRetryingProof ? 'Retrying...' : 'RETRY UPLOAD'}</button></>}
      <Link to="/sales/new-sale" onClick={() => { setTransaction(null); setVerified(false); setPageError(null); updateProof(undefined); setPendingStoragePath(undefined); setQuantity(1) }} className="flex min-h-13 items-center justify-center rounded-2xl bg-redbooth-600 font-bold text-white">New Sale</Link>
      <Link to="/sales/transactions" className="block text-center text-sm font-semibold text-gray-600">View Today's Transactions</Link>
    </div>
  )

  if(offlineSaved)return <div className="space-y-5 pt-5"><SalesNotice tone="success">Sale saved offline. It will sync automatically when internet returns.</SalesNotice><button type="button" onClick={()=>{setOfflineSaved(false);setQuantity(1);updateProof(undefined);setPageError(null)}} className="rb-primary min-h-13 w-full rounded-2xl font-bold">NEW SALE</button><Link to="/sales/transactions" className="block text-center text-sm font-semibold">View Today's Transactions</Link></div>

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pt-3">
      <header><p className="text-xs font-semibold uppercase tracking-widest text-redbooth-600">Point of sale</p><h1 className="mt-1 text-2xl font-bold">New Sale</h1></header>
      <section className="rounded-3xl border bg-white p-6 shadow-sm"><p className="mb-6 text-center text-sm font-medium text-gray-500">Number of Prints</p><QuantityControl value={quantity} onChange={setQuantity} /><div className="mt-7 rounded-2xl bg-gray-50 p-4 text-center"><p className="text-sm text-gray-500">Current price: {price === null ? 'Loading...' : formatEtb(price)}</p><p className="mt-1 text-xl font-bold">Estimated total: {price === null ? '—' : formatEtb(price * quantity)}</p></div></section>
      <fieldset><legend className="mb-2 text-sm font-semibold">Transaction type</legend><div className="grid grid-cols-2 gap-3">{(['STANDARD', 'REPRINT'] as const).map((item) => <label key={item} className={`flex min-h-12 items-center justify-center rounded-xl border font-semibold ${type === item ? 'border-redbooth-500 bg-redbooth-50 text-redbooth-700' : 'bg-white'}`}><input type="radio" className="sr-only" checked={type === item} onChange={() => setType(item)} />{item === 'STANDARD' ? 'Standard' : 'Reprint'}</label>)}</div></fieldset>
      <fieldset><legend className="mb-2 text-sm font-semibold">Payment method</legend><div className="grid grid-cols-3 gap-2">{methods.map((item) => <label key={item.code} className={`flex min-h-12 items-center justify-center rounded-xl border px-2 text-sm font-semibold ${method === item.code ? 'border-redbooth-500 bg-redbooth-50 text-redbooth-700' : 'bg-white'}`}><input type="radio" className="sr-only" checked={method === item.code} onChange={() => { setMethod(item.code); updateProof(undefined); setPageError(null) }} />{item.display_name}</label>)}</div></fieldset>
      {proofRequired
        ? <PaymentProofPicker file={proof} onChange={updateProof} onError={setPageError} />
        : method && <div className="rounded-2xl border bg-gray-50 p-4 text-sm font-medium text-gray-600">No payment proof required for {selectedMethod?.display_name ?? method}.</div>}
      {pageError && <SalesNotice>{pageError}</SalesNotice>}
      <button disabled={isSubmittingSale || price === null || !method} className="min-h-14 w-full rounded-2xl bg-redbooth-600 px-5 text-lg font-bold text-white disabled:opacity-60">{isSubmittingSale ? 'Saving Sale...' : 'Confirm Sale'}</button>
    </form>
  )
}
