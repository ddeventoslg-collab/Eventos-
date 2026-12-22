ALTER TABLE `EmailVerificationToken` ADD COLUMN `targetEmail` VARCHAR(191) NULL;

CREATE TABLE `TransactionalMail` (
  `id` VARCHAR(191) NOT NULL,
  `kind` VARCHAR(40) NOT NULL,
  `recipientHash` VARCHAR(64) NOT NULL,
  `status` VARCHAR(20) NOT NULL,
  `attempts` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `TransactionalMail_createdAt_idx` (`createdAt`),
  INDEX `TransactionalMail_recipientHash_createdAt_idx` (`recipientHash`, `createdAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
