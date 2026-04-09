import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Wallet, WalletStatus } from '../../entity/wallet.entity';
import { IdempotencyRepository } from './repository/idempotency.repository';
import { LedgerRepository } from './repository/ledger.repository';
import { MongoTransactionRunner } from './repository/mongo-transaction.runner';
import { WalletRepository } from './repository/wallet.repository';
import { WalletService } from './wallet.service';

function makeWallet(overrides: Partial<Wallet> = {}): Wallet {
  return {
    walletId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ownerId: 'user-1',
    currency: 'USD',
    balance: '100.00',
    status: WalletStatus.ACTIVE,
    ...overrides,
  } as Wallet;
}

describe('WalletService', () => {
  let service: WalletService;
  let walletRepository: {
    create: jest.Mock;
    findLeanByWalletId: jest.Mock;
    findLeanByWalletIdWithSession: jest.Mock;
    topupActive: jest.Mock;
    payActiveIfSolvent: jest.Mock;
    debitActiveForTransfer: jest.Mock;
    creditActiveForTransfer: jest.Mock;
    suspendByWalletId: jest.Mock;
  };
  let ledgerRepository: { insertMany: jest.Mock };
  let idempotencyRepository: {
    findResponseByKey: jest.Mock;
    trySaveResponse: jest.Mock;
  };
  let transactionRunner: { runInTransaction: jest.Mock };

  const fakeSession = { tag: 'session' };

  beforeEach(async () => {
    walletRepository = {
      create: jest.fn(),
      findLeanByWalletId: jest.fn(),
      findLeanByWalletIdWithSession: jest.fn(),
      topupActive: jest.fn(),
      payActiveIfSolvent: jest.fn(),
      debitActiveForTransfer: jest.fn(),
      creditActiveForTransfer: jest.fn(),
      suspendByWalletId: jest.fn(),
    };
    ledgerRepository = { insertMany: jest.fn().mockResolvedValue(undefined) };
    idempotencyRepository = {
      findResponseByKey: jest.fn(),
      trySaveResponse: jest.fn().mockResolvedValue(undefined),
    };
    transactionRunner = {
      runInTransaction: jest.fn(async (fn: (s: unknown) => Promise<unknown>) =>
        fn(fakeSession),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WalletService,
        { provide: WalletRepository, useValue: walletRepository },
        { provide: LedgerRepository, useValue: ledgerRepository },
        { provide: IdempotencyRepository, useValue: idempotencyRepository },
        { provide: MongoTransactionRunner, useValue: transactionRunner },
      ],
    }).compile();

    service = module.get(WalletService);
  });

  describe('createWallet', () => {
    it('creates an ACTIVE wallet with zero balance', async () => {
      const created = makeWallet({ balance: '0.00' });
      walletRepository.create.mockResolvedValue(created);

      const out = await service.createWallet({
        ownerId: 'user-1',
        currency: 'usd',
      });

      expect(out.balance).toBe('0.00');
      expect(out.status).toBe(WalletStatus.ACTIVE);
      expect(walletRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: 'user-1',
          currency: 'USD',
          balance: '0.00',
          status: WalletStatus.ACTIVE,
        }),
      );
    });

    it('throws ConflictException on duplicate owner + currency', async () => {
      walletRepository.create.mockRejectedValue({ code: 11000 });
      await expect(
        service.createWallet({ ownerId: 'u', currency: 'USD' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('getWallet', () => {
    it('returns wallet snapshot', async () => {
      const w = makeWallet();
      walletRepository.findLeanByWalletId.mockResolvedValue(w);

      const out = await service.getWallet(w.walletId);
      expect(out.walletId).toBe(w.walletId);
      expect(out.balance).toBe('100.00');
    });

    it('throws when missing', async () => {
      walletRepository.findLeanByWalletId.mockResolvedValue(null);
      await expect(service.getWallet('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('topup', () => {
    it('applies top-up and writes a ledger row', async () => {
      const updated = makeWallet({ balance: '150.25' });
      walletRepository.topupActive.mockResolvedValue(updated);

      const out = await service.topup(updated.walletId, '50.25', undefined);

      expect(out.balance).toBe('150.25');
      expect(walletRepository.topupActive).toHaveBeenCalledWith(
        updated.walletId,
        '50.25',
        fakeSession,
      );
      expect(ledgerRepository.insertMany).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'TOPUP',
            amount: '50.25',
            balanceAfter: '150.25',
          }),
        ]),
        fakeSession,
      );
    });

    it('rejects invalid amounts', async () => {
      await expect(
        service.topup(makeWallet().walletId, '0', undefined),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws when wallet missing', async () => {
      walletRepository.topupActive.mockResolvedValue(null);
      walletRepository.findLeanByWalletIdWithSession.mockResolvedValue(null);

      await expect(
        service.topup(makeWallet().walletId, '10', undefined),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws when wallet suspended', async () => {
      const suspended = makeWallet({ status: WalletStatus.SUSPENDED });
      walletRepository.topupActive.mockResolvedValue(null);
      walletRepository.findLeanByWalletIdWithSession.mockResolvedValue(
        suspended,
      );

      await expect(
        service.topup(suspended.walletId, '10', undefined),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('returns stored response for idempotent replay', async () => {
      const stored = {
        walletId: makeWallet().walletId,
        ownerId: 'x',
        currency: 'USD',
        balance: '99.00',
        status: WalletStatus.ACTIVE,
      };
      idempotencyRepository.findResponseByKey.mockResolvedValue(stored);

      const out = await service.topup(makeWallet().walletId, '10', 'idem-1');
      expect(out).toEqual(stored);
      expect(walletRepository.topupActive).not.toHaveBeenCalled();
    });
  });

  describe('pay', () => {
    it('debits wallet when funds sufficient', async () => {
      const after = makeWallet({ balance: '50.00' });
      walletRepository.payActiveIfSolvent.mockResolvedValue(after);

      const out = await service.pay(after.walletId, '50.00', undefined);
      expect(out.balance).toBe('50.00');
      expect(ledgerRepository.insertMany).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'PAY',
            amount: '-50.00',
          }),
        ]),
        fakeSession,
      );
    });

    it('fails when insufficient funds', async () => {
      const w = makeWallet({ balance: '10.00' });
      walletRepository.payActiveIfSolvent.mockResolvedValue(null);
      walletRepository.findLeanByWalletIdWithSession.mockResolvedValue(w);

      await expect(
        service.pay(w.walletId, '20.00', undefined),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('fails when suspended', async () => {
      const w = makeWallet({ status: WalletStatus.SUSPENDED });
      walletRepository.payActiveIfSolvent.mockResolvedValue(null);
      walletRepository.findLeanByWalletIdWithSession.mockResolvedValue(w);

      await expect(
        service.pay(w.walletId, '1.00', undefined),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });

  describe('transfer', () => {
    it('rejects same wallet', async () => {
      const id = makeWallet().walletId;
      await expect(
        service.transfer({
          fromWalletId: id,
          toWalletId: id,
          amountRaw: '1',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects currency mismatch', async () => {
      const from = makeWallet({ currency: 'USD' });
      const to = makeWallet({
        walletId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12',
        currency: 'EUR',
      });

      walletRepository.findLeanByWalletIdWithSession
        .mockResolvedValueOnce(from)
        .mockResolvedValueOnce(to);

      await expect(
        service.transfer({
          fromWalletId: from.walletId,
          toWalletId: to.walletId,
          amountRaw: '10.00',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('moves funds between ACTIVE wallets', async () => {
      const fromBefore = makeWallet({ balance: '100.00' });
      const toBefore = makeWallet({
        walletId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12',
        ownerId: 'user-2',
        balance: '0.00',
      });
      const fromAfter = makeWallet({ balance: '70.00' });
      const toAfter = makeWallet({
        walletId: toBefore.walletId,
        ownerId: 'user-2',
        balance: '30.00',
      });

      walletRepository.findLeanByWalletIdWithSession
        .mockResolvedValueOnce(fromBefore)
        .mockResolvedValueOnce(toBefore);

      walletRepository.debitActiveForTransfer.mockResolvedValue(fromAfter);
      walletRepository.creditActiveForTransfer.mockResolvedValue(toAfter);

      const out = await service.transfer({
        fromWalletId: fromBefore.walletId,
        toWalletId: toBefore.walletId,
        amountRaw: '30.00',
      });

      expect(out.from.balance).toBe('70.00');
      expect(out.to.balance).toBe('30.00');
      expect(ledgerRepository.insertMany).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'TRANSFER_OUT',
            amount: '-30.00',
          }),
          expect.objectContaining({
            type: 'TRANSFER_IN',
            amount: '30.00',
          }),
        ]),
        fakeSession,
      );
    });

    it('rejects transfer to a suspended wallet before mutating balances', async () => {
      const fromBefore = makeWallet({ balance: '100.00' });
      const toBefore = makeWallet({
        walletId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12',
        status: WalletStatus.SUSPENDED,
        balance: '0.00',
      });

      walletRepository.findLeanByWalletIdWithSession
        .mockResolvedValueOnce(fromBefore)
        .mockResolvedValueOnce(toBefore);

      await expect(
        service.transfer({
          fromWalletId: fromBefore.walletId,
          toWalletId: toBefore.walletId,
          amountRaw: '10.00',
        }),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(walletRepository.debitActiveForTransfer).not.toHaveBeenCalled();
    });
  });

  describe('suspend', () => {
    it('marks wallet SUSPENDED and records ledger', async () => {
      const suspended = makeWallet({ status: WalletStatus.SUSPENDED });
      walletRepository.suspendByWalletId.mockResolvedValue(suspended);

      const out = await service.suspend(suspended.walletId);
      expect(out.status).toBe(WalletStatus.SUSPENDED);
      expect(ledgerRepository.insertMany).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'SUSPEND',
            amount: '0.00',
          }),
        ]),
        fakeSession,
      );
    });
  });
});
