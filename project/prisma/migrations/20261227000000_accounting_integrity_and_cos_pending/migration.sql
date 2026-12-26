-- AlterTable Shipment: add cosPending flag for strict Pending Vendor Cost workflow
ALTER TABLE `Shipment` ADD COLUMN `cosPending` BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX `Shipment_organizationId_cosPending_idx` ON `Shipment`(`organizationId`, `cosPending`);

-- AlterTable CustomerTransaction: add durable paymentId / invoiceId links
ALTER TABLE `CustomerTransaction` ADD COLUMN `paymentId` INTEGER NULL, ADD COLUMN `invoiceId` INTEGER NULL;
CREATE UNIQUE INDEX `CustomerTransaction_organizationId_paymentId_key` ON `CustomerTransaction`(`organizationId`, `paymentId`);
CREATE INDEX `CustomerTransaction_organizationId_invoiceId_idx` ON `CustomerTransaction`(`organizationId`, `invoiceId`);

-- AlterTable VendorTransaction: add durable paymentId / invoiceId links
ALTER TABLE `VendorTransaction` ADD COLUMN `paymentId` INTEGER NULL, ADD COLUMN `invoiceId` INTEGER NULL;
CREATE UNIQUE INDEX `VendorTransaction_organizationId_paymentId_key` ON `VendorTransaction`(`organizationId`, `paymentId`);
CREATE INDEX `VendorTransaction_organizationId_invoiceId_idx` ON `VendorTransaction`(`organizationId`, `invoiceId`);

-- AlterTable JournalEntry: add durable paymentId / invoiceId links
ALTER TABLE `JournalEntry` ADD COLUMN `paymentId` INTEGER NULL, ADD COLUMN `invoiceId` INTEGER NULL;
CREATE INDEX `JournalEntry_organizationId_paymentId_idx` ON `JournalEntry`(`organizationId`, `paymentId`);
CREATE INDEX `JournalEntry_organizationId_invoiceId_idx` ON `JournalEntry`(`organizationId`, `invoiceId`);
