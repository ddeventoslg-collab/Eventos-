-- CreateTable
CREATE TABLE `CertificateTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `series` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `design` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CertificateTemplate_organizationId_id_key`(`organizationId`, `id`),
    UNIQUE INDEX `CertificateTemplate_organizationId_series_revision_key`(`organizationId`, `series`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Certification` (
    `organizationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(30) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `threshold` INTEGER NOT NULL,
    `hours` DOUBLE NOT NULL,
    `revision` INTEGER NOT NULL,

    PRIMARY KEY (`organizationId`, `eventId`, `kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Certificate` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `registrationId` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(30) NOT NULL,
    `code` CHAR(48) NOT NULL,
    `digest` CHAR(64) NOT NULL,
    `pdf` MEDIUMBLOB NOT NULL,
    `publicInfo` JSON NOT NULL,
    `policyRevision` INTEGER NOT NULL,
    `threshold` INTEGER NOT NULL,
    `hours` DOUBLE NOT NULL,
    `percent` DOUBLE NOT NULL,
    `exception` VARCHAR(500) NULL,
    `active` BOOLEAN NULL DEFAULT true,
    `issuedAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `reason` VARCHAR(500) NULL,

    UNIQUE INDEX `Certificate_code_key`(`code`),
    INDEX `Certificate_organizationId_templateId_idx`(`organizationId`, `templateId`),
    UNIQUE INDEX `Certificate_organizationId_registrationId_kind_active_key`(`organizationId`, `registrationId`, `kind`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CertificateTemplate` ADD CONSTRAINT `CertificateTemplate_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Certification` ADD CONSTRAINT `Certification_organizationId_eventId_fkey` FOREIGN KEY (`organizationId`, `eventId`) REFERENCES `Event`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Certification` ADD CONSTRAINT `Certification_organizationId_templateId_fkey` FOREIGN KEY (`organizationId`, `templateId`) REFERENCES `CertificateTemplate`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Certificate` ADD CONSTRAINT `Certificate_organizationId_registrationId_fkey` FOREIGN KEY (`organizationId`, `registrationId`) REFERENCES `Registration`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Certificate` ADD CONSTRAINT `Certificate_organizationId_templateId_fkey` FOREIGN KEY (`organizationId`, `templateId`) REFERENCES `CertificateTemplate`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
