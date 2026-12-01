import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { db } from "../lib/db.ts";
import { createTestDatabase } from "./postgres-fixture.ts";
import { readShopDirectory } from "../lib/shop-directory.ts";

test("the shop directory lists and searches public shop details", async () => {

  const closeDatabase = await createTestDatabase();
  try {
    assert.deepEqual(await readShopDirectory(""), []);

    const settings = {
      whatsappNumber: "60123456789", qrCodeUrl: "", qrAccountName: "", qrBankLabel: "", passwordHash: "test",
    };
    const kakiSelam = { storeName: "kakiselam", storeSlug: "kakiselam.guni", bio: "" };
    const kedaiBundle = { storeName: "Kedai Bundle KL", storeSlug: "kedaibundle.kl", bio: "Vintage drops" };
    await db().seller.createMany({ data: [
      { ...kakiSelam, ...settings },
      { ...kedaiBundle, ...settings },
    ] });

    assert.deepEqual(await readShopDirectory(""), [kedaiBundle, kakiSelam]);
    assert.deepEqual(await readShopDirectory("  Kaki Selam  "), [kakiSelam]);
    assert.deepEqual(await readShopDirectory("@KAKISELAM.GUNI"), [kakiSelam]);
    assert.deepEqual(await readShopDirectory("bundle kl"), [kedaiBundle]);
    assert.deepEqual(await readShopDirectory("missing shop"), []);

    const hooks = registerHooks({
      resolve(specifier, context, nextResolve) {
        const path = specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier;
        return nextResolve(path, context);
      },
    });
    const [{ readDirectoryPage }, { readShopOverview }] = await Promise.all([
      import("../app/shop-directory.ts"),
      import("../app/admin/dashboard/shop-overview.ts"),
    ]).finally(() => hooks.deregister());
    const unicodeShop = { storeName: "BÜNDLE\u00a0KL", storeSlug: "bundle-unicode", bio: "" };
    await db().seller.create({ data: { ...unicodeShop, ...settings } });
    assert.deepEqual((await readDirectoryPage("bündle kl", 1)).shops.map(shop => shop.storeSlug), [unicodeShop.storeSlug]);
    assert.deepEqual((await readDirectoryPage("@KAKISELAM.GUNI", 1)).shops.map(shop => shop.storeSlug), [kakiSelam.storeSlug]);
    assert.equal((await readDirectoryPage("missing shop", 1)).total, 0);
    assert.deepEqual((await readShopOverview(1, "guni", "ACTIVE")).shopRows.map(shop => shop.storeSlug), [kakiSelam.storeSlug]);
    assert.equal((await readShopOverview(1, "guni", "HELD")).matches, 0);
  } finally {
    await closeDatabase();
  }
});
