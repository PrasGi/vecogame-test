import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateWalletRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  ownerId: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(3)
  @Matches(/^[A-Za-z]{3}$/)
  currency: string;
}
