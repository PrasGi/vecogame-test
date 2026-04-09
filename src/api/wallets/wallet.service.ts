import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  assertIsoCurrency,
  decimalToMoneyString,
  parseMoneyInput,
} from '../../common/money';
import { LedgerEntryType } from '../../entity/ledger-entry.entity';
import { Wallet, WalletStatus } from '../../entity/wallet.entity';
import {
  CreateWalletCommand,
  TransferWalletsResult,
  WalletSnapshot,
} from './wallet.types';
import { IdempotencyRepository } from './repository/idempotency.repository';
import { LedgerRepository } from './repository/ledger.repository';
import { MongoTransactionRunner } from './repository/mongo-transaction.runner';
import { WalletRepository } from './repository/wallet.repository';

@Injectable()
export class WalletService {
  constructor(
    private readonly walletRepository: WalletRepository,
    private readonly ledgerRepository: LedgerRepository,
    private readonly idempotencyRepository: IdempotencyRepository,
    private readonly transactionRunner: MongoTransactionRunner,
  ) {}

  async createWallet(command: CreateWalletCommand): Promise<WalletSnapshot> {
    const currency = this.normalizeCurrency(command.currency);
    try {
      const wallet = await this.walletRepository.create({
        walletId: randomUUID(),
        ownerId: command.ownerId.trim(),
        currency,
        balance: '0.00',
        status: WalletStatus.ACTIVE,
      });
      return this.toSnapshot(wallet);
    } catch (err: unknown) {
      if (this.isDuplicateKey(err)) {
        throw new ConflictException(
          'Wallet already exists for this owner and currency',
        );
      }
      throw err;
    }
  }

  async getWallet(walletId: string): Promise<WalletSnapshot> {
    const w = await this.walletRepository.findLeanByWalletId(walletId);
    if (!w) {
      throw new NotFoundException('Wallet not found');
    }
    return this.leanToSnapshot(w);
  }

  async topup(
    walletId: string,
    amountRaw: string,
    idempotencyKey?: string,
  ): Promise<WalletSnapshot> {
    const amountStr = this.normalizeAmount(amountRaw);
    if (idempotencyKey) {
      const replay =
        await this.idempotencyRepository.findResponseByKey(idempotencyKey);
      if (replay) {
        return replay as unknown as WalletSnapshot;
      }
    }
    const result = await this.transactionRunner.runInTransaction(
      async (session) => {
        const updated = await this.walletRepository.topupActive(
          walletId,
          amountStr,
          session,
        );
        if (!updated) {
          const exists =
            await this.walletRepository.findLeanByWalletIdWithSession(
              walletId,
              session,
            );
          if (!exists) {
            throw new NotFoundException('Wallet not found');
          }
          throw new UnprocessableEntityException('Wallet is suspended');
        }
        await this.ledgerRepository.insertMany(
          [
            {
              walletId,
              type: LedgerEntryType.TOPUP,
              amount: amountStr,
              currency: updated.currency,
              balanceAfter: updated.balance,
              idempotencyKey: idempotencyKey ?? undefined,
            },
          ],
          session,
        );
        return this.docToSnapshot(updated);
      },
    );
    if (idempotencyKey) {
      await this.idempotencyRepository.trySaveResponse(idempotencyKey, {
        walletId: result.walletId,
        ownerId: result.ownerId,
        currency: result.currency,
        balance: result.balance,
        status: result.status,
      });
    }
    return result;
  }

  async pay(
    walletId: string,
    amountRaw: string,
    idempotencyKey?: string,
  ): Promise<WalletSnapshot> {
    const amountStr = this.normalizeAmount(amountRaw);
    if (idempotencyKey) {
      const replay =
        await this.idempotencyRepository.findResponseByKey(idempotencyKey);
      if (replay) {
        return replay as unknown as WalletSnapshot;
      }
    }
    const result = await this.transactionRunner.runInTransaction(
      async (session) => {
        const updated = await this.walletRepository.payActiveIfSolvent(
          walletId,
          amountStr,
          session,
        );
        if (!updated) {
          const exists =
            await this.walletRepository.findLeanByWalletIdWithSession(
              walletId,
              session,
            );
          if (!exists) {
            throw new NotFoundException('Wallet not found');
          }
          if (exists.status !== WalletStatus.ACTIVE) {
            throw new UnprocessableEntityException('Wallet is suspended');
          }
          throw new UnprocessableEntityException('Insufficient funds');
        }
        await this.ledgerRepository.insertMany(
          [
            {
              walletId,
              type: LedgerEntryType.PAY,
              amount: `-${amountStr}`,
              currency: updated.currency,
              balanceAfter: updated.balance,
              idempotencyKey: idempotencyKey ?? undefined,
            },
          ],
          session,
        );
        return this.docToSnapshot(updated);
      },
    );
    if (idempotencyKey) {
      await this.idempotencyRepository.trySaveResponse(idempotencyKey, {
        walletId: result.walletId,
        ownerId: result.ownerId,
        currency: result.currency,
        balance: result.balance,
        status: result.status,
      });
    }
    return result;
  }

  async transfer(params: {
    fromWalletId: string;
    toWalletId: string;
    amountRaw: string;
    idempotencyKey?: string;
  }): Promise<TransferWalletsResult> {
    const { fromWalletId, toWalletId, idempotencyKey } = params;
    if (fromWalletId === toWalletId) {
      throw new BadRequestException('Cannot transfer to the same wallet');
    }
    const amountStr = this.normalizeAmount(params.amountRaw);
    if (idempotencyKey) {
      const replay =
        await this.idempotencyRepository.findResponseByKey(idempotencyKey);
      if (replay) {
        return replay as unknown as TransferWalletsResult;
      }
    }
    const result = await this.transactionRunner.runInTransaction(
      async (session) => {
        const from = await this.walletRepository.findLeanByWalletIdWithSession(
          fromWalletId,
          session,
        );
        const to = await this.walletRepository.findLeanByWalletIdWithSession(
          toWalletId,
          session,
        );
        if (!from) {
          throw new NotFoundException('Source wallet not found');
        }
        if (!to) {
          throw new NotFoundException('Destination wallet not found');
        }
        if (from.currency !== to.currency) {
          throw new BadRequestException('Currency mismatch');
        }
        if (from.status !== WalletStatus.ACTIVE) {
          throw new UnprocessableEntityException('Source wallet is suspended');
        }
        if (to.status !== WalletStatus.ACTIVE) {
          throw new UnprocessableEntityException(
            'Destination wallet is suspended',
          );
        }
        const fromUpdated = await this.walletRepository.debitActiveForTransfer(
          fromWalletId,
          amountStr,
          session,
        );
        if (!fromUpdated) {
          throw new UnprocessableEntityException('Insufficient funds');
        }
        const toUpdated = await this.walletRepository.creditActiveForTransfer(
          toWalletId,
          amountStr,
          session,
        );
        if (!toUpdated) {
          throw new UnprocessableEntityException(
            'Destination wallet is suspended',
          );
        }
        await this.ledgerRepository.insertMany(
          [
            {
              walletId: fromWalletId,
              type: LedgerEntryType.TRANSFER_OUT,
              amount: `-${amountStr}`,
              currency: fromUpdated.currency,
              balanceAfter: fromUpdated.balance,
              idempotencyKey: idempotencyKey ?? undefined,
            },
            {
              walletId: toWalletId,
              type: LedgerEntryType.TRANSFER_IN,
              amount: amountStr,
              currency: toUpdated.currency,
              balanceAfter: toUpdated.balance,
              idempotencyKey: idempotencyKey ?? undefined,
            },
          ],
          session,
        );
        return {
          from: this.docToSnapshot(fromUpdated),
          to: this.docToSnapshot(toUpdated),
        };
      },
    );
    if (idempotencyKey) {
      await this.idempotencyRepository.trySaveResponse(idempotencyKey, {
        from: {
          walletId: result.from.walletId,
          ownerId: result.from.ownerId,
          currency: result.from.currency,
          balance: result.from.balance,
          status: result.from.status,
        },
        to: {
          walletId: result.to.walletId,
          ownerId: result.to.ownerId,
          currency: result.to.currency,
          balance: result.to.balance,
          status: result.to.status,
        },
      });
    }
    return result;
  }

  async suspend(walletId: string): Promise<WalletSnapshot> {
    return this.transactionRunner.runInTransaction(async (session) => {
      const updated = await this.walletRepository.suspendByWalletId(
        walletId,
        session,
      );
      if (!updated) {
        throw new NotFoundException('Wallet not found');
      }
      await this.ledgerRepository.insertMany(
        [
          {
            walletId,
            type: LedgerEntryType.SUSPEND,
            amount: '0.00',
            currency: updated.currency,
            balanceAfter: updated.balance,
          },
        ],
        session,
      );
      return this.docToSnapshot(updated);
    });
  }

  private normalizeCurrency(raw: string): string {
    try {
      return assertIsoCurrency(raw);
    } catch {
      throw new BadRequestException('Invalid currency');
    }
  }

  private normalizeAmount(raw: string): string {
    try {
      return decimalToMoneyString(parseMoneyInput(String(raw)));
    } catch (e: unknown) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'INVALID_AMOUNT') {
        throw new BadRequestException(
          'Invalid amount: must be a positive decimal with at least 0.01 after rounding',
        );
      }
      throw new BadRequestException('Invalid amount');
    }
  }

  private leanToSnapshot(
    w: Pick<Wallet, 'walletId' | 'ownerId' | 'currency' | 'balance' | 'status'>,
  ): WalletSnapshot {
    return {
      walletId: w.walletId,
      ownerId: w.ownerId,
      currency: w.currency,
      balance: w.balance,
      status: w.status,
    };
  }

  private docToSnapshot(
    w: Pick<Wallet, 'walletId' | 'ownerId' | 'currency' | 'balance' | 'status'>,
  ): WalletSnapshot {
    return this.leanToSnapshot(w);
  }

  private toSnapshot(
    w: Pick<Wallet, 'walletId' | 'ownerId' | 'currency' | 'balance' | 'status'>,
  ): WalletSnapshot {
    return this.leanToSnapshot(w);
  }

  private isDuplicateKey(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: number }).code === 11000
    );
  }
}
