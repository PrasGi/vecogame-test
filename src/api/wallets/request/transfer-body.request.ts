import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class TransferBodyRequest {
  @IsUUID('4')
  fromWalletId: string;

  @IsUUID('4')
  toWalletId: string;

  @IsString()
  @IsNotEmpty()
  amount: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  idempotencyKey?: string;
}
