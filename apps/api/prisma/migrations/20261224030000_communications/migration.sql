-- AlterTable
ALTER TABLE `EmailAccount` ADD COLUMN `localOnly` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `nextSend` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Registration` ADD COLUMN `promoAt` DATETIME(3) NULL,
    ADD COLUMN `promoToken` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `MailTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `design` JSON NOT NULL,
    `revision` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MailTemplate_organizationId_idx`(`organizationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MailRule` (
    `organizationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `templateId` VARCHAR(191) NULL,
    `minutes` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `actorId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`organizationId`, `eventId`, `kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MailJob` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `senderId` VARCHAR(191) NOT NULL,
    `registrationId` VARCHAR(191) NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `batch` VARCHAR(191) NOT NULL,
    `fingerprint` CHAR(64) NOT NULL,
    `templateId` VARCHAR(191) NULL,
    `certificateId` VARCHAR(191) NULL,
    `promotional` BOOLEAN NOT NULL DEFAULT false,
    `scheduled` DATETIME(3) NOT NULL,
    `state` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `error` VARCHAR(191) NULL,
    `localMime` MEDIUMBLOB NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MailJob_fingerprint_key`(`fingerprint`),
    INDEX `MailJob_organizationId_state_scheduled_idx`(`organizationId`, `state`, `scheduled`),
    INDEX `MailJob_organizationId_eventId_createdAt_idx`(`organizationId`, `eventId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Registration_promoToken_key` ON `Registration`(`promoToken`);

-- AddForeignKey
ALTER TABLE `MailTemplate` ADD CONSTRAINT `MailTemplate_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MailRule` ADD CONSTRAINT `MailRule_organizationId_eventId_fkey` FOREIGN KEY (`organizationId`, `eventId`) REFERENCES `Event`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MailJob` ADD CONSTRAINT `MailJob_organizationId_eventId_fkey` FOREIGN KEY (`organizationId`, `eventId`) REFERENCES `Event`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
