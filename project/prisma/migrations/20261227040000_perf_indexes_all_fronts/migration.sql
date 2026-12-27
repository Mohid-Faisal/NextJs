-- CreateIndex (Shipment)
CREATE INDEX `Shipment_organizationId_shipmentDate_idx` ON `Shipment`(`organizationId`, `shipmentDate`);
CREATE INDEX `Shipment_organizationId_deliveryStatus_shipmentDate_idx` ON `Shipment`(`organizationId`, `deliveryStatus`, `shipmentDate`);
CREATE INDEX `Shipment_organizationId_destination_idx` ON `Shipment`(`organizationId`, `destination`);
CREATE INDEX `Shipment_organizationId_senderName_shipmentDate_idx` ON `Shipment`(`organizationId`, `senderName`, `shipmentDate`);
CREATE INDEX `Shipment_organizationId_recipientName_shipmentDate_idx` ON `Shipment`(`organizationId`, `recipientName`, `shipmentDate`);
CREATE INDEX `Shipment_organizationId_invoiceStatus_idx` ON `Shipment`(`organizationId`, `invoiceStatus`);

-- CreateIndex (Customers & Vendors)
CREATE INDEX `Customers_organizationId_ActiveStatus_idx` ON `Customers`(`organizationId`, `ActiveStatus`);
CREATE INDEX `Customers_organizationId_currentBalance_idx` ON `Customers`(`organizationId`, `currentBalance`);
CREATE INDEX `Customers_organizationId_createdAt_idx` ON `Customers`(`organizationId`, `createdAt`);
CREATE INDEX `Vendors_organizationId_currentBalance_idx` ON `Vendors`(`organizationId`, `currentBalance`);

-- CreateIndex (Zone, RemoteArea & Rate)
CREATE INDEX `Zone_organizationId_service_zone_idx` ON `Zone`(`organizationId`, `service`, `zone`);
CREATE INDEX `Zone_organizationId_country_idx` ON `Zone`(`organizationId`, `country`);
CREATE INDEX `RemoteArea_organizationId_uploadedAt_idx` ON `RemoteArea`(`organizationId`, `uploadedAt`);
CREATE INDEX `RemoteArea_organizationId_company_uploadedAt_idx` ON `RemoteArea`(`organizationId`, `company`, `uploadedAt`);
CREATE INDEX `Rate_organizationId_service_docType_weight_idx` ON `Rate`(`organizationId`, `service`, `docType`, `weight`);
CREATE INDEX `Rate_organizationId_service_zone_idx` ON `Rate`(`organizationId`, `service`, `zone`);

-- CreateIndex (Accounting — requested by @perf-accounting)
CREATE INDEX `CustomerTransaction_organizationId_customerId_createdAt_idx` ON `CustomerTransaction`(`organizationId`, `customerId`, `createdAt`);
CREATE INDEX `VendorTransaction_organizationId_vendorId_createdAt_idx` ON `VendorTransaction`(`organizationId`, `vendorId`, `createdAt`);
CREATE INDEX `Payment_organizationId_transactionType_date_idx` ON `Payment`(`organizationId`, `transactionType`, `date`);
CREATE INDEX `Payment_organizationId_transactionType_toVendorId_date_idx` ON `Payment`(`organizationId`, `transactionType`, `toVendorId`, `date`);
CREATE INDEX `Payment_organizationId_transactionType_fromCustomerId_date_idx` ON `Payment`(`organizationId`, `transactionType`, `fromCustomerId`, `date`);
CREATE INDEX `Invoice_organizationId_profile_status_invoiceDate_idx` ON `Invoice`(`organizationId`, `profile`, `status`, `invoiceDate`);
CREATE INDEX `Invoice_organizationId_profile_vendorId_status_idx` ON `Invoice`(`organizationId`, `profile`, `vendorId`, `status`);
CREATE INDEX `Invoice_organizationId_profile_customerId_status_idx` ON `Invoice`(`organizationId`, `profile`, `customerId`, `status`);
CREATE INDEX `JournalEntry_organizationId_reference_idx` ON `JournalEntry`(`organizationId`, `reference`);

-- CreateIndex (Marketplace)
CREATE INDEX `MarketplaceInquiry_emailVerified_shipmentStage_idx` ON `MarketplaceInquiry`(`emailVerified`, `shipmentStage`);
CREATE INDEX `MarketplaceQuote_status_idx` ON `MarketplaceQuote`(`status`);
CREATE INDEX `MarketplaceQuote_createdAt_idx` ON `MarketplaceQuote`(`createdAt`);
