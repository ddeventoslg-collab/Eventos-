ALTER TABLE `Session` ADD COLUMN `previousTokenHash` VARCHAR(64) NULL, ADD COLUMN `lastActiveAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), ADD UNIQUE INDEX `Session_previousTokenHash_key`(`previousTokenHash`);

CREATE TABLE `AuthThrottle` (
  `keyHash` VARCHAR(64) NOT NULL,
  `failures` INTEGER NOT NULL DEFAULT 0,
  `windowStart` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lockedUntil` DATETIME(3) NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`keyHash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
