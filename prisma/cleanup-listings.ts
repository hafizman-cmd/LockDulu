import "dotenv/config";
import { db, writeTransaction } from "../lib/db.ts";
import { purgeDeletedListings, removeQueuedListingPhotos } from "../lib/listing-cleanup.ts";

const batchSize = 50;

try {
  let purged = 0;
  while (true) {
    const { count } = await writeTransaction(tx => purgeDeletedListings(tx, {}, batchSize));
    purged += count;
    if (count < batchSize) break;
  }

  let removed = 0;
  let after = "";
  while (true) {
    const batch = await db().listingPhotoCleanup.findMany({
      where: { name: { gt: after } }, orderBy: { name: "asc" }, take: batchSize,
    });
    if (!batch.length) break;
    removed += await removeQueuedListingPhotos(batch.map(({ name }) => name));
    after = batch[batch.length - 1].name;
  }
  const pending = await db().listingPhotoCleanup.count();
  console.log(`Purged ${purged} listings, cleared ${removed} photo cleanup entries. ${pending} photos pending cleanup.`);
  if (pending) process.exitCode = 1;
} finally {
  await db().$disconnect();
}
