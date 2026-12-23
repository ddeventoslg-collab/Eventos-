-- AlterTable
ALTER TABLE `Event` ADD COLUMN `accepting` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `closesAt` DATETIME(3) NULL,
    ADD COLUMN `opensAt` DATETIME(3) NULL,
    ADD COLUMN `registrationFormId` VARCHAR(191) NULL,
    ADD COLUMN `uniqueEmail` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `Registration` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `versionId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `answers` JSON NOT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `manual` BOOLEAN NOT NULL DEFAULT false,
    `consentAt` DATETIME(3) NOT NULL,
    `consentText` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Registration_organizationId_eventId_status_idx`(`organizationId`, `eventId`, `status`),
    INDEX `Registration_organizationId_eventId_email_idx`(`organizationId`, `eventId`, `email`),
    INDEX `Registration_organizationId_versionId_idx`(`organizationId`, `versionId`),
    UNIQUE INDEX `Registration_organizationId_id_key`(`organizationId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `FormVersion_organizationId_id_key` ON `FormVersion`(`organizationId`, `id`);

-- AddForeignKey
ALTER TABLE `Registration` ADD CONSTRAINT `Registration_organizationId_eventId_fkey` FOREIGN KEY (`organizationId`, `eventId`) REFERENCES `Event`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Registration` ADD CONSTRAINT `Registration_organizationId_versionId_fkey` FOREIGN KEY (`organizationId`, `versionId`) REFERENCES `FormVersion`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
