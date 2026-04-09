import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';

@Injectable()
export class MongoTransactionRunner {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async runInTransaction<T>(
    fn: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let out: T;
      await session.withTransaction(async () => {
        out = await fn(session);
      });
      return out!;
    } finally {
      await session.endSession();
    }
  }
}
