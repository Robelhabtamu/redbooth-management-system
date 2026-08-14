import type { PaymentMethod, SaleTransaction, SalesDayContext, TransactionType } from '../../salesperson/types'

export type OfflineOperationStatus = 'PENDING_SYNC' | 'SYNCING' | 'FAILED'
export type OfflineSalePayload = { businessDayId: string; transactionType: TransactionType; quantity: number; paymentMethod: string; createdAt: string; cachedPrice: number; proofRequired: boolean; userId: string }
export type OfflineOperation = { id: string; clientOperationId: string; operationType: 'SALE'; payload: OfflineSalePayload; status: OfflineOperationStatus; serverRecordId?: string; createdAt: string; updatedAt: string; attemptCount: number; lastError?: string }
export type OfflineFile = { id: string; operationId: string; blob: Blob; name: string; type: string; pendingStoragePath?: string }
export type CachedSalesContext = { id: 'sales-context'; userId: string; context: SalesDayContext; price: number; methods: PaymentMethod[]; cachedAt: string }
export type OfflineQueueSnapshot = { pending: number; failed: number; syncing: boolean; lastSyncedAt?: string }
export type PendingSaleTransaction = SaleTransaction & { sync_status: 'PENDING_SYNC' | 'SYNC_ERROR'; client_operation_id: string }
