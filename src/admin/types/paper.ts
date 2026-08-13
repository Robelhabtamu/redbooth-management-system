export type PaperStatus = 'BALANCED' | 'DIFFERENCE' | 'OPEN' | 'NOT_STARTED'
export type AdminPaperFilters = { businessDate: string; locationId: string; boothId: string; status: string; search: string; sort: string }
export type AdminPaperRow = {
  businessDayId: string | null; businessDate: string; startedAt: string | null; closedAt: string | null
  dayStatus: string; boothId: string; boothName: string; boothCode: string; locationId: string; locationName: string
  salespersonName: string | null; startingPaper: number; addedPaper: number; availablePaper: number; soldPrints: number
  faultyPaper: number; expectedRemaining: number; actualRemaining: number | null; difference: number | null
  closingStatus: string | null; paperStatus: PaperStatus
}
export type AdminPaperSummary = { totalAvailable: number; soldPrints: number; faultyPaper: number; balancedBooths: number; differenceBooths: number }
export type AdminPaperOptions = { locations: Array<{id:string;name:string}>; booths: Array<{id:string;name:string;code:string;locationId:string;locationName:string}> }
export type PaperHistoryItem = { id:string; type:'STARTING'|'ADDITION'|'FAULTY'; quantity:number; reason?:string; notes?:string|null; actorName:string; createdAt:string; proofUrl:string|null }
export type AdminPaperDetail = { row:AdminPaperRow; movements:PaperHistoryItem[]; faulty:PaperHistoryItem[] }
