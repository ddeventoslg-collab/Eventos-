-- CreateTable
CREATE TABLE `EventForm` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `draft` JSON NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `published` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `EventForm_organizationId_eventId_idx`(`organizationId`, `eventId`),
    UNIQUE INDEX `EventForm_organizationId_id_key`(`organizationId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FormVersion` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `formId` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL,
    `definition` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `FormVersion_organizationId_formId_number_key`(`organizationId`, `formId`, `number`),
    UNIQUE INDEX `FormVersion_organizationId_formId_revision_key`(`organizationId`, `formId`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Event_organizationId_id_key` ON `Event`(`organizationId`, `id`);

-- AddForeignKey
ALTER TABLE `EventForm` ADD CONSTRAINT `EventForm_organizationId_eventId_fkey` FOREIGN KEY (`organizationId`, `eventId`) REFERENCES `Event`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `FormVersion` ADD CONSTRAINT `FormVersion_organizationId_formId_fkey` FOREIGN KEY (`organizationId`, `formId`) REFERENCES `EventForm`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
