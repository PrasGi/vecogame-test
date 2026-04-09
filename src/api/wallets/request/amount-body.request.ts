import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AmountBodyRequest {
  @IsString()
  @IsNotEmpty()
  amount: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  idempotencyKey?: string;
}
