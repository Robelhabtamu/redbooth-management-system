import { useCallback, useEffect, useState } from 'react'
import { getOperations, OFFLINE_QUEUE_CHANGED } from '../services/offlineQueueService'
import { getLastSync, syncOfflineQueue } from '../sync/offlineSyncService'
import type { OfflineQueueSnapshot } from '../types/offlineTypes'

export function useOfflineQueue(){
  const[online,setOnline]=useState(navigator.onLine)
  const[snapshot,setSnapshot]=useState<OfflineQueueSnapshot>({pending:0,failed:0,syncing:false})
  const refresh=useCallback(async()=>{const operations=await getOperations();setSnapshot({pending:operations.filter(o=>o.status!=='FAILED').length,failed:operations.filter(o=>o.status==='FAILED').length,syncing:operations.some(o=>o.status==='SYNCING'),lastSyncedAt:await getLastSync()})},[])
  const automaticSync=useCallback(async()=>{await syncOfflineQueue();await refresh()},[refresh])
  const syncNow=useCallback(async()=>{await syncOfflineQueue(true);await refresh()},[refresh])
  useEffect(()=>{const onOnline=()=>{setOnline(true);void automaticSync()},onOffline=()=>setOnline(false),onChange=()=>void refresh(),onVisibility=()=>{if(document.visibilityState==='visible'&&navigator.onLine)void automaticSync()};window.addEventListener('online',onOnline);window.addEventListener('offline',onOffline);window.addEventListener(OFFLINE_QUEUE_CHANGED,onChange);document.addEventListener('visibilitychange',onVisibility);void refresh();if(navigator.onLine)void automaticSync();return()=>{window.removeEventListener('online',onOnline);window.removeEventListener('offline',onOffline);window.removeEventListener(OFFLINE_QUEUE_CHANGED,onChange);document.removeEventListener('visibilitychange',onVisibility)}},[automaticSync,refresh])
  return{online,snapshot,syncNow}
}
