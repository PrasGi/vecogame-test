import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/** Values persisted on the `wallets` collection. */
export enum WalletStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export type WalletDocument = HydratedDocument<Wallet>;

@Schema({ collection: 'wallets', timestamps: true })
export class Wallet {
  @Prop({ required: true, unique: true, index: true })
  walletId: string;

  @Prop({ required: true, index: true })
  ownerId: string;

  /** ISO 4217 uppercase, e.g. USD */
  @Prop({ required: true, uppercase: true })
  currency: string;

  /** Decimal string with 2 fractional digits, e.g. "1000.50" */
  @Prop({ required: true, default: '0.00' })
  balance: string;

  @Prop({
    required: true,
    type: String,
    enum: WalletStatus,
    default: WalletStatus.ACTIVE,
  })
  status: WalletStatus;
}

export const WalletSchema = SchemaFactory.createForClass(Wallet);

WalletSchema.index({ ownerId: 1, currency: 1 }, { unique: true });
