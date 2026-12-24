-- CreateTable
CREATE TABLE `QrPass` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `registrationId` VARCHAR(191) NOT NULL,
    `digest` CHAR(64) NOT NULL,
    `active` BOOLEAN NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `revokedAt` DATETIME(3) NULL,

    UNIQUE INDEX `QrPass_digest_key`(`digest`),
    UNIQUE INDEX `QrPass_organizationId_registrationId_active_key`(`organizationId`, `registrationId`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `QrPass` ADD CONSTRAINT `QrPass_organizationId_registrationId_fkey` FOREIGN KEY (`organizationId`, `registrationId`) REFERENCES `Registration`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
