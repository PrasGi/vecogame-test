import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/** Values persisted on the `ledger_entries` collection. */
export enum LedgerEntryType {
  TOPUP = 'TOPUP',
  PAY = 'PAY',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  SUSPEND = 'SUSPEND',
}

export type LedgerEntryDocument = HydratedDocument<LedgerEntry>;

@Schema({
  collection: 'ledger_entries',
  timestamps: { createdAt: true, updatedAt: false },
})
export class LedgerEntry {
  @Prop({ required: true, index: true })
  walletId: string;

  @Prop({ required: true, type: String, enum: LedgerEntryType })
  type: LedgerEntryType;

  /**
   * Signed decimal string for this entry’s effect: top-up / transfer in positive;
   * pay / transfer out negative.
   */
  @Prop({ required: true })
  amount: string;

  @Prop({ required: true })
  currency: string;

  @Prop({ required: true })
  balanceAfter: string;

  @Prop({ index: true, sparse: true })
  idempotencyKey?: string;
}

export const LedgerEntrySchema = SchemaFactory.createForClass(LedgerEntry);
