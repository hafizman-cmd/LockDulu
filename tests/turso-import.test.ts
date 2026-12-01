import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { createClient } from "@libsql/client";
import { Client } from "pg";
import { db } from "../lib/db.ts";
import { importTurso } from "../prisma/import-turso.ts";
import { createTestDatabase } from "./postgres-fixture.ts";

test("Turso import preserves orders, rolls back rehearsals and refuses a populated target", async () => {
  const closeDatabase = await createTestDatabase();
  const target = new Client({ connectionString: process.env.DATABASE_URL });
  const source = createClient({ url: ":memory:", intMode: "bigint" });
  try {
    const directory = new URL("../prisma/migrations/", import.meta.url);
    const migrations = await readdir(directory, { withFileTypes: true });
    for (const name of migrations.filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
      if (name === "20261129100000_listing_cleanup") break;
      await source.executeMultiple(await readFile(new URL(`${name}/migration.sql`, directory), "utf8"));
    }
    await source.executeMultiple(`
      INSERT INTO "Seller" ("id", "storeName", "storeSlug", "bio", "whatsappNumber", "qrCodeUrl", "qrAccountName",
        "qrBankLabel", "passwordHash", "createdAt") VALUES ('seller','Shop','shop','','','','','','hash','2026-11-23 01:02:03');
      INSERT INTO "Garment" ("id", "sellerId", "code", "title", "brand", "category", "price", "pitInches", "lengthInches",
        "conditionGrade", "conditionNotes", "images", "flawPins", "hidden", "deletedAt")
        VALUES ('item','seller','B-001','Vintage tee','Test','Tee',30.15,22,28,'LIKE_NEW','','["/sample/tee.svg"]','[]',1,1795478400000);
      INSERT INTO "Order" ("id","sellerId","totalAmount","itemAmount","shippingFee","holdBoxDays","qrCodeUrl",
        "qrAccountName","qrBankLabel","garmentCode","buyerAccessHash","paymentStatus")
        VALUES ('order','seller',38.15,30.15,8,7,'','','','B-001','access-hash','VERIFIED_PAID');
      INSERT INTO "OrderItem" ("id","orderId","garmentId") VALUES ('link','order','item');
      INSERT INTO "RequestBudget" ("key","count","expiresAt") VALUES ('test',1,9007199254740993);
    `);
    await target.connect();
    const dryRun = await importTurso(source, target, false);
    assert.equal(dryRun.OrderItem, 1);
    assert.equal(dryRun.ListingPhotoCleanup, 0);
    assert.equal(await db().seller.count(), 0);
    assert.deepEqual(await importTurso(source, target, true), dryRun);
    const seller = await db().seller.findUniqueOrThrow({ where: { id: "seller" } });
    assert.equal(seller.createdAt.toISOString(), "2026-11-23T01:02:03.000Z");
    assert.equal(seller.passwordHash, "hash");
    const order = await db().order.findUniqueOrThrow({ where: { id: "order" }, include: { items: { include: { garment: true } } } });
    assert.equal(order.totalAmount.toFixed(2), "38.15");
    assert.equal(order.paymentStatus, "VERIFIED_PAID");
    const { garment } = order.items[0];
    assert.equal(garment.hidden, true);
    assert.equal(garment.deletedAt?.getTime(), 1795478400000);
    assert.deepEqual(garment.images, ["/sample/tee.svg"]);
    assert.equal((await db().requestBudget.findUniqueOrThrow({ where: { key: "test" } })).expiresAt, 9007199254740993n);
    await assert.rejects(importTurso(source, target, true), /already contains data/);
    assert.equal(await db().order.count(), 1);
  } finally {
    source.close();
    await target.end();
    await closeDatabase();
  }
});
