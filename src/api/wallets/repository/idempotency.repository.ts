import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { IdempotencyRecord } from '../../../entity/idempotency-record.entity';

@Injectable()
export class IdempotencyRepository {
  constructor(
    @InjectModel(IdempotencyRecord.name)
    private readonly model: Model<IdempotencyRecord>,
  ) {}

  async findResponseByKey(
    key: string,
  ): Promise<Record<string, unknown> | null> {
    const doc = await this.model.findOne({ key }).lean().exec();
    return doc ? doc.response : null;
  }

  async trySaveResponse(
    key: string,
    response: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.model.create({ key, response });
    } catch (err: unknown) {
      if (!this.isDuplicateKey(err)) {
        throw err;
      }
      const existing = await this.model.findOne({ key }).lean().exec();
      if (existing) {
        return;
      }
      throw err;
    }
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
