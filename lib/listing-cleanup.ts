import { Prisma } from "../generated/prisma/client.ts";
import { db } from "./db.ts";
import { HttpError } from "./http.ts";
import { garmentImages } from "./inventory.ts";
import { mediaImageUrl, storage } from "./storage.ts";

export async function requireAvailableImages(tx: Prisma.TransactionClient, urls: string[]) {
  const names = imageNames(urls);
  if (!names.length) return;
  // Check the queue and storage in the same transaction as the new reference.
  // A concurrent delete must either see that reference or win and block reuse.
  const queued = await tx.listingPhotoCleanup.count({ where: { name: { in: names } } });
  if (queued || !(await Promise.all(names.map(name => storage.hasImage(name)))).every(Boolean)) {
    throw new HttpError("A selected image is no longer available. Upload it again.", 409);
  }
}

function imageNames(urls: string[]) {
  return [...new Set(urls.flatMap(url => mediaImageUrl.exec(url)?.[1] ?? []))];
}

const purgeableListing = {
  deletedAt: { not: null },
  OR: [
    { status: "AVAILABLE", orderItem: null },
    { status: "SOLD", orderItem: { order: { paymentStatus: "VERIFIED_PAID",
      OR: [{ shippedAt: { not: null } }, { shipmentReconciledAt: { not: null } }],
    } } },
  ],
} satisfies Prisma.GarmentWhereInput;

export async function purgeDeletedListings(tx: Prisma.TransactionClient, scope: Prisma.GarmentWhereInput = {}, take?: number) {
  const garments = await tx.garment.findMany({
    where: { AND: [purgeableListing, scope] }, take, orderBy: { id: "asc" },
    select: { id: true, sellerId: true, publishRequestId: true, code: true, title: true, images: true,
      orderItem: { select: { order: { select: { id: true, garmentTitle: true } } } } },
  });
  if (!garments.length) return { count: 0, names: [] };

  const publishes = garments.flatMap(({ id, sellerId, publishRequestId, code }) =>
    publishRequestId ? [{ sellerId, publishRequestId, garmentId: id, code }] : []);
  if (publishes.length) await tx.deletedListingPublish.createMany({ data: publishes });
  for (const garment of garments) {
    const order = garment.orderItem?.order;
    if (order && order.garmentTitle === null) {
      await tx.order.update({ where: { id: order.id }, data: { garmentTitle: garment.title } });
    }
  }
  const ids = garments.map(garment => garment.id);
  await tx.orderItem.deleteMany({ where: { garmentId: { in: ids } } });
  await tx.garment.deleteMany({ where: { id: { in: ids } } });

  const candidates = imageNames(garments.flatMap(garment => garmentImages(garment.images)));
  if (!candidates.length) return { count: ids.length, names: [] };

  // Uploaded URLs have historically been reusable. Check other listings, shop
  // images and saved checkout QR URLs before scheduling a physical deletion.
  const unused = await tx.$queryRaw<{ name: string }[]>(Prisma.sql`
    WITH candidate(name) AS (VALUES ${Prisma.join(candidates.map(name => Prisma.sql`(${name}::text)`))})
    INSERT INTO "ListingPhotoCleanup" ("name")
    SELECT name FROM candidate
    WHERE NOT EXISTS (
      SELECT 1 FROM "Garment", jsonb_array_elements(
        CASE WHEN jsonb_typeof("Garment"."images") = 'array' THEN "Garment"."images" ELSE '[]'::jsonb END
      ) AS image(value)
      WHERE jsonb_typeof(image.value) = 'string' AND (
        (image.value #>> '{}') LIKE '%/' || candidate.name OR
        (image.value #>> '{}') LIKE '%/' || candidate.name || '?%' OR
        (image.value #>> '{}') LIKE '%/' || candidate.name || '#%'
      )
    ) AND NOT EXISTS (
      SELECT 1 FROM "Seller"
      WHERE "bannerImageUrl" = '/api/media/' || candidate.name OR "qrCodeUrl" = '/api/media/' || candidate.name
    ) AND NOT EXISTS (
      SELECT 1 FROM "Order" WHERE "qrCodeUrl" = '/api/media/' || candidate.name
    )
    ON CONFLICT ("name") DO NOTHING
    RETURNING "name"
  `);
  return { count: ids.length, names: unused.map(({ name }) => name) };
}

export async function removeQueuedListingPhotos(names: string[]) {
  // The queue entry survives a failed removal or an interrupted request.
  // Deletion of an already missing file is safe on retry.
  let removed = 0;
  for (let offset = 0; offset < names.length; offset += 10) {
    const batch = names.slice(offset, offset + 10);
    const results = await Promise.allSettled(batch.map(name => storage.removeImage(name)));
    const completed = batch.filter((_, index) => {
      const result = results[index];
      if (result.status === "fulfilled") return true;
      console.error("Listing photo cleanup will need a retry.", result.reason);
      return false;
    });
    if (!completed.length) continue;
    try {
      await db().listingPhotoCleanup.deleteMany({ where: { name: { in: completed } } });
      removed += completed.length;
    } catch (error) {
      console.error("Listing photo cleanup could not record the removal.", error);
    }
  }
  return removed;
}
