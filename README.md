# E-Wallet API (NestJS + MongoDB)

Multi-currency wallet backend with a append-only ledger, decimal-safe balances, MongoDB transactions, and idempotent mutating operations.

## Requirements

- Node.js 18+
- MongoDB **replica set** (required for multi-document transactions). Local single-node replica set example:

```bash
mongod --replSet rs0 --port 27017
# once: mongosh --eval 'rs.initiate()'
```

- Connection string via **`MONGODB_URI`** (defaults to `mongodb://127.0.0.1:27017/ewallet`).

## Setup

```bash
npm install
```

## Run

```bash
# development
npm run start:dev

# production build
npm run build && npm run start:prod
```

Default HTTP port: **`PORT`** env or `3000`.

## Testing

```bash
npm test              # unit tests (no database)
npm run test:cov      # coverage
npm run test:e2e      # sample HTTP smoke test (needs app + Mongo if routes touch DB)
```

## API (summary)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/wallets` | Create wallet `{ "ownerId", "currency" }` (ISO 4217, e.g. `USD`) |
| `GET` | `/wallets/:id` | Wallet UUID v4 → balance + status |
| `POST` | `/wallets/:id/topup` | `{ "amount": "100.50" }` |
| `POST` | `/wallets/:id/pay` | `{ "amount": "10.25" }` |
| `POST` | `/wallets/transfer` | `{ "fromWalletId", "toWalletId", "amount" }` (same currency) |
| `POST` | `/wallets/:id/suspend` | Suspend wallet |

**Idempotency:** Send **`Idempotency-Key`** header and/or `idempotencyKey` in the body for `topup`, `pay`, and `transfer`. Replays return the stored result without duplicating effects (see assumptions below).

## Assumptions

1. **Money:** Amounts are validated and rounded with **two** decimal places (half-up). Values that round to `0.00` are rejected. Arithmetic uses `decimal.js`; balances are stored as **strings** in MongoDB; updates use aggregation pipelines with `$toDecimal` / `$round` so debits are **atomic** and concurrency-safe vs. simple read-modify-write.
2. **One wallet per (owner, currency):** Enforced with a unique index.
3. **Ledger:** Each balance change records a ledger row (`TOPUP`, `PAY`, `TRANSFER_IN` / `TRANSFER_OUT`, `SUSPEND`). Wallet balance should match the net sum of ledger amounts for that `walletId` (application logic maintains this inside transactions).
4. **Idempotency:** Idempotency records are written **after** a successful transaction. A crash between commit and record write could in theory allow a duplicate retry to apply twice; production systems often persist idempotency inside the same transaction or use a two-phase claim. Documented here for transparency.
5. **Transactions:** `topup`, `pay`, `transfer`, and `suspend` use `ClientSession.withTransaction`. MongoDB must support transactions (replica set / Atlas).

## Example

```bash
# Create wallet
curl -s -X POST http://localhost:3000/wallets \
  -H 'Content-Type: application/json' \
  -d '{"ownerId":"user-1","currency":"USD"}'

# Top-up (use returned walletId)
curl -s -X POST http://localhost:3000/wallets/<walletId>/topup \
  -H 'Content-Type: application/json' \
  -d '{"amount":"1000.50"}'
```

---

Original NestJS starter notes: [NestJS Documentation](https://docs.nestjs.com).
