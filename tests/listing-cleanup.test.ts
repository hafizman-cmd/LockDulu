import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { db } from "../lib/db.ts";
import { createTestDatabase } from "./postgres-fixture.ts";
import { lockItem, preparePayment, reviewOrder, submitReceipt } from "../lib/inventory.ts";

test("listing cleanup preserves shared photos and orders and retries interrupted removals", async t => {
  const cwd = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), "lockdulu-listing-cleanup-"));
  process.env.LOCKDULU_TEST_PAYMENTS = "1";
  process.env.VERCEL = "";
  process.env.BLOB_READ_WRITE_TOKEN = "";
  process.env.BLOB_STORE_ID = "";

  const closeDatabase = await createTestDatabase();
  try {
    process.chdir(directory);
    await mkdir("public/uploads", { recursive: true });
    const { storage } = await import("../lib/storage.ts");
    const { listGarment, deleteGarment, lockerLookup, markShipped, sellerHistory, updateShopProfile } = await import("../lib/seller.ts");
    const settings = { bio: "", whatsappNumber: "60123456789", qrCodeUrl: "/sample/duitnow.svg",
      qrAccountName: "Test seller", qrBankLabel: "Test bank", passwordHash: "test" };
    const seller = await db().seller.create({ data: { ...settings, storeName: "Test shop", storeSlug: "test" } });
    const other = await db().seller.create({ data: { ...settings, storeName: "Other shop", storeSlug: "other" } });
    const listing = { title: "Test shirt", brand: "Test", category: "Tee", price: "30.00", pitInches: 22,
      lengthInches: 28, conditionGrade: "LIKE_NEW", conditionNotes: "", flawPins: [] } as const;

    async function photo() {
      const name = randomUUID() + ".webp";
      const path = join(directory, "public", "uploads", name);
      await writeFile(path, "image fixture");
      return { name, path, url: `/api/media/${name}` };
    }

    const shared = await photo();
    const unshared = await photo();
    const banner = await photo();
    await updateShopProfile(other.id, { storeName: other.storeName, bio: "", bannerImageUrl: banner.url });
    const values = { ...listing, images: [shared.url, unshared.url, banner.url], flawPins: [] };
    const publishRequestId = randomUUID();
    const first = await listGarment(seller.id, values, null, publishRequestId);
    const second = await listGarment(other.id, { ...values, images: [shared.url] }, null);
    await assert.rejects(deleteGarment(other.id, first.id), { status: 404 });
    assert.deepEqual(await deleteGarment(seller.id, first.id), { ok: true });
    assert.equal(await db().garment.findUnique({ where: { id: first.id } }), null);
    assert.deepEqual(await listGarment(seller.id, values, null, publishRequestId), first);
    assert.equal(await db().garment.count(), 1);
    await assert.rejects(readFile(unshared.path), { code: "ENOENT" });
    await assert.rejects(listGarment(seller.id, values, null), { status: 409 });
    assert.ok(await readFile(shared.path));
    assert.ok(await readFile(banner.path));

    const buyerToken = "a".repeat(64);
    const { quote } = await lockItem(second.id, buyerToken);
    const details = { buyerName: "Test Buyer", buyerPhone: "60199999999",
      shippingAddress: "12 Jalan Merdeka", fulfillmentType: "SHIP_NOW" } as const;
    await preparePayment(quote.orderId, buyerToken, details);
    await submitReceipt(quote.orderId, buyerToken, details, "test.bin");
    await reviewOrder(other.id, quote.orderId, true);
    await db().order.update({ where: { id: quote.orderId }, data: { garmentTitle: null } });
    await deleteGarment(other.id, second.id);
    assert.ok(await readFile(shared.path));
    assert.equal((await lockerLookup(quote.orderId, [buyerToken]))[0]?.image, shared.url);
    await markShipped(other.id, [quote.orderId]);
    await assert.rejects(readFile(shared.path), { code: "ENOENT" });
    const [history] = (await sellerHistory(other.id, 1)).orders;
    assert.equal(history.title, listing.title);
    assert.equal(history.image, null);
    assert.equal(history.hasReceipt, true);
    assert.ok(history.shippedAt);

    const retry = await photo();
    const legacy = await photo();
    const failed = await listGarment(seller.id, { ...values, images: [retry.url] }, null);
    const earlier = await listGarment(seller.id, { ...values, images: [legacy.url] }, null);
    await db().garment.update({ where: { id: earlier.id }, data: { deletedAt: new Date(), hidden: true } });
    t.mock.method(storage, "removeImage", async () => { throw new Error("Storage unavailable"); });
    const errorLog = t.mock.method(console, "error", () => {});
    assert.deepEqual(await deleteGarment(seller.id, failed.id), { ok: true });
    assert.equal(errorLog.mock.callCount(), 1);
    assert.equal(await db().listingPhotoCleanup.count({ where: { name: retry.name } }), 1);
    assert.ok(await readFile(retry.path));
    await assert.rejects(listGarment(seller.id, { ...values, images: [retry.url] }, null), { status: 409 });

    const cleanupScript = fileURLToPath(new URL("../prisma/cleanup-listings.ts", import.meta.url));
    assert.match(execFileSync(process.execPath, ["--experimental-strip-types", cleanupScript], { encoding: "utf8" }), /Purged 1 listings, cleared 2 photo/);
    assert.equal(await db().garment.count(), 0);
    assert.equal(await db().listingPhotoCleanup.count(), 0);
    await assert.rejects(readFile(retry.path), { code: "ENOENT" });
    await assert.rejects(readFile(legacy.path), { code: "ENOENT" });
    assert.ok(await readFile(banner.path));
    assert.match(execFileSync(process.execPath, ["--experimental-strip-types", cleanupScript], { encoding: "utf8" }), /Purged 0 listings, cleared 0 photo/);

    t.mock.restoreAll();
    const concurrent = await photo();
    const concurrentValues = { ...values, images: [concurrent.url] };
    const original = await listGarment(seller.id, concurrentValues, null);
    const [deletion, publish] = await Promise.allSettled([
      deleteGarment(seller.id, original.id), listGarment(other.id, concurrentValues, null),
    ]);
    if (deletion.status === "rejected") throw deletion.reason;
    assert.equal(await db().garment.findUnique({ where: { id: original.id } }), null);
    if (publish.status === "fulfilled") {
      assert.ok(await readFile(concurrent.path));
      assert.equal(await db().garment.count(), 1);
    } else {
      assert.equal(publish.reason.status, 409);
      await assert.rejects(readFile(concurrent.path), { code: "ENOENT" });
    }
  } finally {
    await closeDatabase();
    process.chdir(cwd);
    await rm(directory, { recursive: true, maxRetries: 5 });
  }
});
