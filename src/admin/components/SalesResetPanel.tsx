import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { getSalesResetTargets, resetBusinessDaySales } from '../services/adminSettingsService'
import type { SalesResetTarget } from '../types/settings'
import { formatAdminEtb } from '../utils/format'

export function SalesResetPanel(){
  const[targets,setTargets]=useState<SalesResetTarget[]>([]),[selectedId,setSelectedId]=useState(''),[reason,setReason]=useState(''),[confirmation,setConfirmation]=useState(''),[loading,setLoading]=useState(true),[submitting,setSubmitting]=useState(false),[message,setMessage]=useState<{error:boolean;text:string}|null>(null)
  const selected=useMemo(()=>targets.find(target=>target.businessDayId===selectedId),[selectedId,targets])
  async function load(){setLoading(true);try{const next=await getSalesResetTargets();setTargets(next);setSelectedId(current=>next.some(target=>target.businessDayId===current)?current:(next[0]?.businessDayId??''))}catch(cause){setMessage({error:true,text:cause instanceof Error?cause.message:'Unable to load open days.'})}finally{setLoading(false)}}
  useEffect(()=>{void load()},[])
  async function submit(event:FormEvent){event.preventDefault();if(!selected)return;if(confirmation!=='RESET')return setMessage({error:true,text:'Type RESET exactly to confirm.'});if(reason.trim().length<5)return setMessage({error:true,text:'Enter a reset reason of at least 5 characters.'});setSubmitting(true);setMessage(null);try{const count=await resetBusinessDaySales(selected.businessDayId,reason);setMessage({error:false,text:`${count} completed ${count===1?'transaction was':'transactions were'} cancelled. Historical records were preserved.`});setReason('');setConfirmation('');await load()}catch(cause){setMessage({error:true,text:cause instanceof Error?cause.message:'Sales could not be reset.'})}finally{setSubmitting(false)}}
  return <form onSubmit={submit} className="space-y-4">
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><p className="font-bold">Danger zone</p><p className="mt-1">This cancels completed sales for one open business day. Transactions and audit history are preserved. Paper additions and faulty-paper records are not changed.</p></div>
    <label className="block text-sm font-semibold">Open business day<select disabled={loading||submitting} value={selectedId} onChange={event=>{setSelectedId(event.target.value);setMessage(null)}} className="mt-2 min-h-11 w-full rounded-lg border bg-white px-3"><option value="">{loading?'Loading open days...':'Select an open day'}</option>{targets.map(target=><option key={target.businessDayId} value={target.businessDayId}>{target.businessDate} — {target.boothName} — {target.salespersonName}</option>)}</select></label>
    {selected&&<dl className="grid grid-cols-3 gap-3 rounded-xl bg-gray-50 p-4 text-sm"><Stat label="Transactions" value={selected.completedTransactions}/><Stat label="Prints" value={selected.prints}/><Stat label="Revenue" value={formatAdminEtb(selected.revenue)}/></dl>}
    <label className="block text-sm font-semibold">Reason<textarea required minLength={5} disabled={submitting} value={reason} onChange={event=>setReason(event.target.value)} placeholder="Why are these sales being reset?" className="mt-2 min-h-24 w-full rounded-lg border p-3"/></label>
    <label className="block text-sm font-semibold">Type RESET to confirm<input required autoComplete="off" disabled={submitting} value={confirmation} onChange={event=>setConfirmation(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border px-3 font-mono"/></label>
    {message&&<p className={`rounded-lg p-3 text-sm font-semibold ${message.error?'bg-red-50 text-red-800':'bg-green-50 text-green-800'}`}>{message.text}</p>}
    <button disabled={submitting||!selected||selected.completedTransactions===0||confirmation!=='RESET'} className="min-h-11 rounded-lg border border-red-300 bg-red-50 px-4 font-bold text-red-700 disabled:cursor-not-allowed disabled:opacity-50">{submitting?'Resetting...':'RESET SALES'}</button>
    {selected?.completedTransactions===0&&<p className="text-sm text-gray-500">This business day has no completed sales to reset.</p>}
  </form>
}
function Stat({label,value}:{label:string;value:string|number}){return <div><dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 font-bold">{value}</dd></div>}
