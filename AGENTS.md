# LockDulu coding guide

LockDulu is a Next.js PWA for one-of-one listings with manual DuitNow receipt review and Prisma/PostgreSQL.

## Navigate

- Search code with `rg "pattern" app components lib prisma tests`. Keep ignore rules enabled for broad searches.
- Start browser mutations at `app/api/actions/route.ts`. Checkout uses `lib/inventory.ts`, seller and fulfillment use `lib/seller.ts`, and moderation uses `app/admin/dashboard/` and `lib/admin.ts`. My orders is `app/locker/`.
- Read `prisma/schema.prisma` before changing persisted state. For missing images, check `app/api/media/` and `lib/storage.ts`. Catalog records and image bytes live separately.
- Use [README.md](README.md) for setup and the relevant section of [docs/operations.md](docs/operations.md) for product or deployment behavior. In AgentsRoom, open `.agentsroom/memory/INDEX.md` and the matching note by explicit path.

## Validate

- Use Node.js 22.18+. Install and dev generate the Prisma client. Run `npm run typecheck` and use `npm run build` for production or PWA changes.
- Run `node --experimental-strip-types --test "{app,components,lib,prisma,tests}/**/*.test.*"` for the full suite. Set `TEST_DATABASE_URL` to a local PostgreSQL connection that can create temporary databases.
- Point `DATABASE_URL` and `DIRECT_URL` at a disposable database when testing migrations or seed changes. Restart dev after schema changes.
