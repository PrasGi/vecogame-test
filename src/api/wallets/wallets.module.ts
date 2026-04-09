import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  IdempotencyRecord,
  IdempotencyRecordSchema,
} from '../../entity/idempotency-record.entity';
import {
  LedgerEntry,
  LedgerEntrySchema,
} from '../../entity/ledger-entry.entity';
import { Wallet, WalletSchema } from '../../entity/wallet.entity';
import { IdempotencyRepository } from './repository/idempotency.repository';
import { LedgerRepository } from './repository/ledger.repository';
import { MongoTransactionRunner } from './repository/mongo-transaction.runner';
import { WalletRepository } from './repository/wallet.repository';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Wallet.name, schema: WalletSchema },
      { name: LedgerEntry.name, schema: LedgerEntrySchema },
      { name: IdempotencyRecord.name, schema: IdempotencyRecordSchema },
    ]),
  ],
  controllers: [WalletController],
  providers: [
    MongoTransactionRunner,
    WalletRepository,
    LedgerRepository,
    IdempotencyRepository,
    WalletService,
  ],
})
export class WalletsModule {}
