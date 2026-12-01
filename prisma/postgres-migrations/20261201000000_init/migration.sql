-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "GarmentStatus" AS ENUM ('AVAILABLE', 'LOCKED', 'PENDING_VERIFICATION', 'SOLD', 'HOLD_BOX');

-- CreateEnum
CREATE TYPE "DropStatus" AS ENUM ('UPCOMING', 'LIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "GarmentCategory" AS ENUM ('Tee', 'Jacket', 'Shirt', 'Pants', 'Sweatshirt');

-- CreateEnum
CREATE TYPE "ConditionGrade" AS ENUM ('DEADSTOCK', 'LIKE_NEW', 'VINTAGE_FADE', 'DISTRESSED');

-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('SHIP_NOW', 'HOLD_BOX');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('AWAITING_RECEIPT', 'PENDING_VERIFICATION', 'VERIFIED_PAID', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ShopStatus" AS ENUM ('ACTIVE', 'HELD', 'DELETED');

-- CreateTable
CREATE TABLE "Seller" (
    "id" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "storeSlug" TEXT NOT NULL,
    "bio" TEXT NOT NULL,
    "bannerImageUrl" TEXT,
    "whatsappNumber" TEXT NOT NULL,
    "qrCodeUrl" TEXT NOT NULL,
    "qrAccountName" TEXT NOT NULL,
    "qrBankLabel" TEXT NOT NULL,
    "holdBoxDays" INTEGER NOT NULL DEFAULT 7,
    "shippingFee" DECIMAL(65,30) NOT NULL DEFAULT 8.00,
    "passwordHash" TEXT NOT NULL,
    "status" "ShopStatus" NOT NULL DEFAULT 'ACTIVE',
    "nextItemNumber" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Seller_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Drop" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "status" "DropStatus" NOT NULL,

    CONSTRAINT "Drop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Garment" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "dropId" TEXT,
    "publishRequestId" TEXT,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "category" "GarmentCategory" NOT NULL,
    "price" DECIMAL(65,30) NOT NULL,
    "pitInches" DOUBLE PRECISION NOT NULL,
    "lengthInches" DOUBLE PRECISION NOT NULL,
    "conditionGrade" "ConditionGrade" NOT NULL,
    "conditionNotes" TEXT NOT NULL,
    "images" JSONB NOT NULL,
    "flawPins" JSONB NOT NULL,
    "status" "GarmentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "lockedUntil" TIMESTAMP(3),
    "lockSessionToken" TEXT,

    CONSTRAINT "Garment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "buyerName" TEXT NOT NULL DEFAULT '',
    "buyerPhone" TEXT NOT NULL DEFAULT '',
    "shippingAddress" TEXT NOT NULL DEFAULT '',
    "fulfillmentType" "FulfillmentType" NOT NULL DEFAULT 'SHIP_NOW',
    "totalAmount" DECIMAL(65,30) NOT NULL,
    "itemAmount" DECIMAL(65,30) NOT NULL,
    "shippingFee" DECIMAL(65,30) NOT NULL,
    "holdBoxDays" INTEGER NOT NULL,
    "qrCodeUrl" TEXT NOT NULL,
    "qrAccountName" TEXT NOT NULL,
    "qrBankLabel" TEXT NOT NULL,
    "garmentCode" TEXT NOT NULL,
    "garmentTitle" TEXT,
    "buyerAccessHash" TEXT NOT NULL,
    "receiptImageUrl" TEXT,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'AWAITING_RECEIPT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "receiptSubmittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "dispatchRequestedAt" TIMESTAMP(3),
    "dispatchGroupId" TEXT,
    "shippedAt" TIMESTAMP(3),
    "shipmentUnconfirmed" BOOLEAN NOT NULL DEFAULT false,
    "shipmentReconciledAt" TIMESTAMP(3),
    "transferReference" TEXT,
    "transferReportedAt" TIMESTAMP(3),
    "transferResolvedAt" TIMESTAMP(3),
    "transferResolution" TEXT,
    "transferVersion" INTEGER NOT NULL DEFAULT 0,
    "transferEscalatedAt" TIMESTAMP(3),
    "refundAmount" DECIMAL(65,30),
    "refundSentOn" TEXT,
    "refundReference" TEXT,
    "refundNote" TEXT,
    "refundDisputedAt" TIMESTAMP(3),

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferEvent" (
    "orderId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "detail" TEXT,

    CONSTRAINT "TransferEvent_pkey" PRIMARY KEY ("orderId","version")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "garmentId" TEXT NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestBudget" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expiresAt" BIGINT NOT NULL,

    CONSTRAINT "RequestBudget_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "DeletedListingPublish" (
    "sellerId" TEXT NOT NULL,
    "publishRequestId" TEXT NOT NULL,
    "garmentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "DeletedListingPublish_pkey" PRIMARY KEY ("sellerId","publishRequestId")
);

-- CreateTable
CREATE TABLE "ListingPhotoCleanup" (
    "name" TEXT NOT NULL,

    CONSTRAINT "ListingPhotoCleanup_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE UNIQUE INDEX "Seller_storeSlug_key" ON "Seller"("storeSlug");

-- CreateIndex
CREATE INDEX "Drop_sellerId_status_scheduledAt_idx" ON "Drop"("sellerId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "Garment_sellerId_status_lockedUntil_idx" ON "Garment"("sellerId", "status", "lockedUntil");

-- CreateIndex
CREATE INDEX "Garment_dropId_idx" ON "Garment"("dropId");

-- CreateIndex
CREATE UNIQUE INDEX "Garment_sellerId_code_key" ON "Garment"("sellerId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Garment_sellerId_publishRequestId_key" ON "Garment"("sellerId", "publishRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_buyerAccessHash_key" ON "Order"("buyerAccessHash");

-- CreateIndex
CREATE INDEX "Order_sellerId_paymentStatus_idx" ON "Order"("sellerId", "paymentStatus");

-- CreateIndex
CREATE INDEX "Order_sellerId_createdAt_id_idx" ON "Order"("sellerId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Order_buyerPhone_paymentStatus_idx" ON "Order"("buyerPhone", "paymentStatus");

-- CreateIndex
CREATE INDEX "Order_sellerId_dispatchGroupId_idx" ON "Order"("sellerId", "dispatchGroupId");

-- CreateIndex
CREATE INDEX "Order_transferEscalatedAt_transferResolvedAt_idx" ON "Order"("transferEscalatedAt", "transferResolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_garmentId_key" ON "OrderItem"("garmentId");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "RequestBudget_expiresAt_idx" ON "RequestBudget"("expiresAt");

-- AddForeignKey
ALTER TABLE "Drop" ADD CONSTRAINT "Drop_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Garment" ADD CONSTRAINT "Garment_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Garment" ADD CONSTRAINT "Garment_dropId_fkey" FOREIGN KEY ("dropId") REFERENCES "Drop"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferEvent" ADD CONSTRAINT "TransferEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_garmentId_fkey" FOREIGN KEY ("garmentId") REFERENCES "Garment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

