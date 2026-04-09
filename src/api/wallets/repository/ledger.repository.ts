import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import {
  LedgerEntry,
  LedgerEntryType,
} from '../../../entity/ledger-entry.entity';

export type LedgerInsertDoc = {
  walletId: string;
  type: LedgerEntryType;
  amount: string;
  currency: string;
  balanceAfter: string;
  idempotencyKey?: string;
};

@Injectable()
export class LedgerRepository {
  constructor(
    @InjectModel(LedgerEntry.name) private readonly model: Model<LedgerEntry>,
  ) {}

  insertMany(docs: LedgerInsertDoc[], session: ClientSession) {
    return this.model.create(docs, { session });
  }
}
