import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { MONEY_DP } from '../../../common/money';
import { Wallet, WalletStatus } from '../../../entity/wallet.entity';

function roundPipelineAdd(amountStr: string): Record<string, unknown>[] {
  return [
    {
      $set: {
        balance: {
          $toString: {
            $round: [
              {
                $add: [{ $toDecimal: '$balance' }, { $toDecimal: amountStr }],
              },
              MONEY_DP,
            ],
          },
        },
      },
    },
  ];
}

function roundPipelineSubtract(amountStr: string): Record<string, unknown>[] {
  return [
    {
      $set: {
        balance: {
          $toString: {
            $round: [
              {
                $subtract: [
                  { $toDecimal: '$balance' },
                  { $toDecimal: amountStr },
                ],
              },
              MONEY_DP,
            ],
          },
        },
      },
    },
  ];
}

@Injectable()
export class WalletRepository {
  constructor(
    @InjectModel(Wallet.name) private readonly model: Model<Wallet>,
  ) {}

  create(data: {
    walletId: string;
    ownerId: string;
    currency: string;
    balance: string;
    status: WalletStatus;
  }) {
    return this.model.create(data);
  }

  findLeanByWalletId(walletId: string) {
    return this.model.findOne({ walletId }).lean().exec();
  }

  findLeanByWalletIdWithSession(walletId: string, session: ClientSession) {
    return this.model.findOne({ walletId }).session(session).lean().exec();
  }

  topupActive(walletId: string, amountStr: string, session: ClientSession) {
    return this.model
      .findOneAndUpdate(
        { walletId, status: WalletStatus.ACTIVE },
        roundPipelineAdd(amountStr),
        { new: true, session },
      )
      .exec();
  }

  payActiveIfSolvent(
    walletId: string,
    amountStr: string,
    session: ClientSession,
  ) {
    return this.model
      .findOneAndUpdate(
        {
          walletId,
          status: WalletStatus.ACTIVE,
          $expr: {
            $gte: [{ $toDecimal: '$balance' }, { $toDecimal: amountStr }],
          },
        },
        roundPipelineSubtract(amountStr),
        { new: true, session },
      )
      .exec();
  }

  debitActiveForTransfer(
    walletId: string,
    amountStr: string,
    session: ClientSession,
  ) {
    return this.payActiveIfSolvent(walletId, amountStr, session);
  }

  creditActiveForTransfer(
    walletId: string,
    amountStr: string,
    session: ClientSession,
  ) {
    return this.topupActive(walletId, amountStr, session);
  }

  suspendByWalletId(walletId: string, session: ClientSession) {
    return this.model
      .findOneAndUpdate(
        { walletId },
        { $set: { status: WalletStatus.SUSPENDED } },
        { new: true, session },
      )
      .exec();
  }
}
