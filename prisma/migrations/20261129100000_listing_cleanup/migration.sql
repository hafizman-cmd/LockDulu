CREATE TABLE "DeletedListingPublish" (
    "sellerId" TEXT NOT NULL,
    "publishRequestId" TEXT NOT NULL,
    "garmentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    PRIMARY KEY ("sellerId", "publishRequestId")
);

CREATE TABLE "ListingPhotoCleanup" (
    "name" TEXT NOT NULL PRIMARY KEY
);
