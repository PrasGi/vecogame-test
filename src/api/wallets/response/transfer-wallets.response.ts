import { TransferWalletsResult } from '../wallet.types';
import { WalletResponse } from './wallet.response';

export class TransferWalletsResponse {
  from: WalletResponse;
  to: WalletResponse;

  static from(result: TransferWalletsResult): TransferWalletsResponse {
    return {
      from: WalletResponse.from(result.from),
      to: WalletResponse.from(result.to),
    };
  }
}
