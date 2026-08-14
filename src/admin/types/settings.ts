export type PaymentMethodSetting = { code: string; displayName: string; active: boolean; sortOrder: number; requiresProof: boolean }
export type VerificationSettings = { paperAddition: boolean; faultyPaper: boolean; closing: boolean }
export type SalesResetTarget = { businessDayId: string; businessDate: string; boothName: string; salespersonName: string; completedTransactions: number; prints: number; revenue: number }
export type AdminSettings = {
  printPrice: number; businessName: string; currency: string
  paymentMethods: PaymentMethodSetting[]; verification: VerificationSettings
}
