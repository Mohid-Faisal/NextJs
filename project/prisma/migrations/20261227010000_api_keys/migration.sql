CREATE TABLE IF NOT EXISTS `ApiKey` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `organizationId` INTEGER NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `keyPrefix` VARCHAR(191) NOT NULL,
  `keyHash` VARCHAR(191) NOT NULL,
  `scopes` JSON NOT NULL,
  `rateLimitPerMin` INTEGER NOT NULL DEFAULT 60,
  `requestCount` INTEGER NOT NULL DEFAULT 0,
  `lastUsedAt` DATETIME(3) NULL,
  `expiresAt` DATETIME(3) NULL,
  `revokedAt` DATETIME(3) NULL,
  `createdByUserId` INTEGER NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `ApiKey_keyHash_key`(`keyHash`),
  INDEX `ApiKey_organizationId_idx`(`organizationId`),
  INDEX `ApiKey_organizationId_revokedAt_idx`(`organizationId`, `revokedAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
