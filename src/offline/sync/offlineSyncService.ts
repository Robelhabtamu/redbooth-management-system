import { attachTransactionProof, createSale } from '../../salesperson/services/salespersonService'
import { getLastSync, setLastSync } from '../db/offlineDb'
import { getFile, getOperations, removeOperation, updateOfflineFile, updateOperation } from '../services/offlineQueueService'

let running:Promise<void>|null=null
const errorMessage=(error:unknown)=>error instanceof Error?error.message:'Synchronization failed.'
const isConnectivityError=(error:unknown)=>!navigator.onLine||/fetch|network connection unavailable|networkerror|load failed/i.test(errorMessage(error))
function friendlyError(error:unknown){const value=errorMessage(error);return value.includes('business day')?value:isConnectivityError(error)?'Waiting for a stable connection.':'This sale requires attention before it can synchronize.'}

export function syncOfflineQueue(retryFailed=false){
  if(running)return running
  running=(async()=>{
    if(!navigator.onLine)return
    const operations=(await getOperations()).filter(operation=>retryFailed||operation.status!=='FAILED').sort((a,b)=>a.createdAt.localeCompare(b.createdAt))
    for(const operation of operations){
      if(!navigator.onLine)break
      await updateOperation({...operation,status:'SYNCING',attemptCount:operation.attemptCount+1,lastError:undefined})
      try{
        let serverId=operation.serverRecordId
        if(!serverId){
          const transaction=await createSale({businessDayId:operation.payload.businessDayId,transactionType:operation.payload.transactionType,quantity:operation.payload.quantity,paymentMethod:operation.payload.paymentMethod,clientOperationId:operation.clientOperationId,clientCreatedAt:operation.payload.createdAt})
          serverId=transaction.id
          operation.serverRecordId=serverId
          await updateOperation(operation)
        }
        if(operation.payload.proofRequired){
          const file=await getFile(operation.id)
          if(!file)throw new Error('The local payment proof is missing.')
          const result=await attachTransactionProof(serverId,operation.payload.userId,new File([file.blob],file.name,{type:file.type}),file.pendingStoragePath)
          if(result.error){file.pendingStoragePath=result.pendingStoragePath;await updateOfflineFile(file);throw new Error(result.error)}
        }
        await removeOperation(operation)
        await setLastSync(new Date().toISOString())
      }catch(error){
        await updateOperation({...operation,status:isConnectivityError(error)?'PENDING_SYNC':'FAILED',serverRecordId:operation.serverRecordId,lastError:friendlyError(error)})
        if(isConnectivityError(error))break
      }
    }
  })().finally(()=>{running=null})
  return running
}
export {getLastSync}
