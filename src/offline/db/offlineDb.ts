import type { CachedSalesContext, OfflineFile, OfflineOperation } from '../types/offlineTypes'

const DB='redbooth-offline',VERSION=1
type Store='offline_operations'|'offline_files'|'cached_business_context'|'metadata'
function database(){return new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open(DB,VERSION);request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('offline_operations'))db.createObjectStore('offline_operations',{keyPath:'id'});if(!db.objectStoreNames.contains('offline_files'))db.createObjectStore('offline_files',{keyPath:'id'});if(!db.objectStoreNames.contains('cached_business_context'))db.createObjectStore('cached_business_context',{keyPath:'id'});if(!db.objectStoreNames.contains('metadata'))db.createObjectStore('metadata',{keyPath:'id'})};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function request<T>(store:Store,mode:IDBTransactionMode,action:(s:IDBObjectStore)=>IDBRequest<T>){const db=await database();return new Promise<T>((resolve,reject)=>{const tx=db.transaction(store,mode),req=action(tx.objectStore(store));req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();tx.onerror=()=>reject(tx.error)})}
export const putOperation=(value:OfflineOperation)=>request('offline_operations','readwrite',s=>s.put(value))
export const getOperations=()=>request<OfflineOperation[]>('offline_operations','readonly',s=>s.getAll())
export const deleteOperation=(id:string)=>request('offline_operations','readwrite',s=>s.delete(id))
export const putFile=(value:OfflineFile)=>request('offline_files','readwrite',s=>s.put(value))
export const getFile=(id:string)=>request<OfflineFile|undefined>('offline_files','readonly',s=>s.get(id))
export const deleteFile=(id:string)=>request('offline_files','readwrite',s=>s.delete(id))
export const putCachedContext=(value:CachedSalesContext)=>request('cached_business_context','readwrite',s=>s.put(value))
export const getCachedContext=()=>request<CachedSalesContext|undefined>('cached_business_context','readonly',s=>s.get('sales-context'))
export const putCachedProfile=(value:{id:'cached-profile';userId:string;profile:unknown})=>request('cached_business_context','readwrite',s=>s.put(value))
export const getCachedProfile=()=>request<{id:'cached-profile';userId:string;profile:unknown}|undefined>('cached_business_context','readonly',s=>s.get('cached-profile'))
export async function setLastSync(value:string){await request('metadata','readwrite',s=>s.put({id:'last-sync',value}))}
export async function getLastSync(){const row=await request<{id:string;value:string}|undefined>('metadata','readonly',s=>s.get('last-sync'));return row?.value}
