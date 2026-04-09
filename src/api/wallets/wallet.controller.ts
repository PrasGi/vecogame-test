import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { AmountBodyRequest } from './request/amount-body.request';
import { CreateWalletRequest } from './request/create-wallet.request';
import { TransferBodyRequest } from './request/transfer-body.request';
import { TransferWalletsResponse } from './response/transfer-wallets.response';
import { WalletResponse } from './response/wallet.response';
import { WalletService } from './wallet.service';

function resolveIdempotency(
  headerKey: string | undefined,
  bodyKey: string | undefined,
): string | undefined {
  const h = headerKey?.trim();
  const b = bodyKey?.trim();
  return h || b || undefined;
}

@Controller('wallets')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Post()
  async create(@Body() body: CreateWalletRequest): Promise<WalletResponse> {
    const snapshot = await this.walletService.createWallet({
      ownerId: body.ownerId,
      currency: body.currency,
    });
    return WalletResponse.from(snapshot);
  }

  @Post('transfer')
  async transfer(
    @Body() body: TransferBodyRequest,
    @Headers('idempotency-key') headerKey?: string,
  ): Promise<TransferWalletsResponse> {
    const result = await this.walletService.transfer({
      fromWalletId: body.fromWalletId,
      toWalletId: body.toWalletId,
      amountRaw: body.amount,
      idempotencyKey: resolveIdempotency(headerKey, body.idempotencyKey),
    });
    return TransferWalletsResponse.from(result);
  }

  @Post(':id/topup')
  async topup(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: AmountBodyRequest,
    @Headers('idempotency-key') headerKey?: string,
  ): Promise<WalletResponse> {
    const snapshot = await this.walletService.topup(
      id,
      body.amount,
      resolveIdempotency(headerKey, body.idempotencyKey),
    );
    return WalletResponse.from(snapshot);
  }

  @Post(':id/pay')
  async pay(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: AmountBodyRequest,
    @Headers('idempotency-key') headerKey?: string,
  ): Promise<WalletResponse> {
    const snapshot = await this.walletService.pay(
      id,
      body.amount,
      resolveIdempotency(headerKey, body.idempotencyKey),
    );
    return WalletResponse.from(snapshot);
  }

  @Post(':id/suspend')
  async suspend(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<WalletResponse> {
    const snapshot = await this.walletService.suspend(id);
    return WalletResponse.from(snapshot);
  }

  @Get(':id')
  async getOne(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<WalletResponse> {
    const snapshot = await this.walletService.getWallet(id);
    return WalletResponse.from(snapshot);
  }
}
