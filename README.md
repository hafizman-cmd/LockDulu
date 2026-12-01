# LockDulu

LockDulu is a mobile-first PWA for Malaysian bundle and vintage drops. Buyers reserve one-of-one garments, pay the seller by DuitNow QR, and submit a receipt for manual review.

## Local setup

Use Node.js 22.18 or newer. Copy `.env.example` to `.env` if needed and keep `.env` private.

- Set `DATABASE_URL` for the app and `DIRECT_URL` for migrations. For local PostgreSQL, use the same URL for both. For Supabase, use its transaction pooler for `DATABASE_URL` and its session pooler for `DIRECT_URL`.
- Set a unique `SEED_SELLER_PASSWORD` of at least 12 characters and a random `SESSION_SECRET` of at least 32 characters.

```sh
npm ci
npm run db:migrate
npm run db:seed
npm run dev
```

Open `http://localhost:3000/kedaibundle.kl` for the seeded shop, `/dashboard` to sign in as `kedaibundle.kl`, or `/locker` for My orders. To try checkout with the sample QR in local development, set `LOCKDULU_TEST_PAYMENTS=1`. The sample QR has no payment destination.

For database tests, set `TEST_DATABASE_URL` to a local PostgreSQL connection with permission to create temporary databases.

Use [AGENTS.md](AGENTS.md) for the code map and validation commands, and [docs/operations.md](docs/operations.md) for production setup, checkout, and shop administration.
