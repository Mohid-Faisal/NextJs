-- CreateIndex
CREATE INDEX `RemoteArea_organizationId_country_idx` ON `RemoteArea`(`organizationId`, `country`);

-- CreateIndex
CREATE INDEX `RemoteArea_organizationId_iataCode_idx` ON `RemoteArea`(`organizationId`, `iataCode`);

-- CreateIndex
CREATE INDEX `JournalEntry_organizationId_date_idx` ON `JournalEntry`(`organizationId`, `date`);

-- CreateIndex
CREATE INDEX `JournalEntry_organizationId_isPosted_date_idx` ON `JournalEntry`(`organizationId`, `isPosted`, `date`);

-- CreateIndex
CREATE INDEX `JournalEntryLine_organizationId_accountId_idx` ON `JournalEntryLine`(`organizationId`, `accountId`);

-- CreateIndex
CREATE INDEX `Payment_organizationId_date_idx` ON `Payment`(`organizationId`, `date`);
