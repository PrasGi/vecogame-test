import { WalletStatus } from '../../../entity/wallet.entity';
import { WalletSnapshot } from '../wallet.types';

export class WalletResponse {
  walletId: string;
  ownerId: string;
  currency: string;
  balance: string;
  status: WalletStatus;

  static from(snapshot: WalletSnapshot): WalletResponse {
    return {
      walletId: snapshot.walletId,
      ownerId: snapshot.ownerId,
      currency: snapshot.currency,
      balance: snapshot.balance,
      status: snapshot.status,
    };
  }
}
