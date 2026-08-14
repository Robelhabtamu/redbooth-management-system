import { deleteFile, deleteOperation, getFile, getOperations, putFile, putOperation } from '../db/offlineDb'
import type { OfflineOperation, OfflineSalePayload, PendingSaleTransaction } from '../types/offlineTypes'

export const OFFLINE_QUEUE_CHANGED='redbooth-offline-queue-changed'
const changed=()=>window.dispatchEvent(new Event(OFFLINE_QUEUE_CHANGED))
export async function queueOfflineSale(payload:OfflineSalePayload,proof?:File,clientOperationId=crypto.randomUUID()){const now=new Date().toISOString(),id=crypto.randomUUID();const operation:OfflineOperation={id,clientOperationId,operationType:'SALE',payload,status:'PENDING_SYNC',createdAt:now,updatedAt:now,attemptCount:0};await putOperation(operation);if(proof)await putFile({id,operationId:id,blob:proof,name:proof.name,type:proof.type});changed();return operation}
export async function pendingSales(businessDayId:string):Promise<PendingSaleTransaction[]>{return (await getOperations()).filter(o=>o.operationType==='SALE'&&o.payload.businessDayId===businessDayId).map(o=>({id:o.serverRecordId??o.id,transaction_number:`LOCAL-${o.clientOperationId.slice(0,8).toUpperCase()}`,business_day_id:o.payload.businessDayId,transaction_type:o.payload.transactionType,quantity:o.payload.quantity,price_per_print:o.payload.cachedPrice,total_amount:o.payload.cachedPrice*o.payload.quantity,payment_method:o.payload.paymentMethod,status:'COMPLETED',created_at:o.payload.createdAt,verified:false,payment_requires_proof:o.payload.proofRequired,sync_status:o.status==='FAILED'?'SYNC_ERROR':'PENDING_SYNC',client_operation_id:o.clientOperationId}))}
export async function updateOperation(operation:OfflineOperation){await putOperation({...operation,updatedAt:new Date().toISOString()});changed()}
export async function updateOfflineFile(file:OfflineFile){await putFile(file);changed()}
export async function removeOperation(operation:OfflineOperation){await deleteOperation(operation.id);await deleteFile(operation.id);changed()}
export {getOperations,getFile}
