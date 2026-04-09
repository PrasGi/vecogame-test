import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type IdempotencyRecordDocument = HydratedDocument<IdempotencyRecord>;

@Schema({
  collection: 'idempotency_records',
  timestamps: { createdAt: true, updatedAt: false },
})
export class IdempotencyRecord {
  @Prop({ required: true, unique: true, index: true })
  key: string;

  @Prop({ type: Object, required: true })
  response: Record<string, unknown>;
}

export const IdempotencyRecordSchema =
  SchemaFactory.createForClass(IdempotencyRecord);
