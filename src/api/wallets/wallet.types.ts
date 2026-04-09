import { WalletStatus } from '../../entity/wallet.entity';

export interface WalletSnapshot {
  walletId: string;
  ownerId: string;
  currency: string;
  balance: string;
  status: WalletStatus;
}

export interface TransferWalletsResult {
  from: WalletSnapshot;
  to: WalletSnapshot;
}

export interface CreateWalletCommand {
  ownerId: string;
  currency: string;
}
