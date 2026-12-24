-- CreateTable
CREATE TABLE `AttendancePlan` (
    `organizationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `mode` VARCHAR(16) NOT NULL,
    `threshold` INTEGER NOT NULL,
    `slots` JSON NOT NULL,

    PRIMARY KEY (`organizationId`, `eventId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttendanceRevision` (
    `id` VARCHAR(191) NOT NULL,
    `organizationId` VARCHAR(191) NOT NULL,
    `registrationId` VARCHAR(191) NOT NULL,
    `slot` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL,
    `entered` DATETIME(3) NULL,
    `exited` DATETIME(3) NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `source` VARCHAR(16) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `AttendanceRevision_organizationId_registrationId_slot_revisi_key`(`organizationId`, `registrationId`, `slot`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AttendancePlan` ADD CONSTRAINT `AttendancePlan_organizationId_eventId_fkey` FOREIGN KEY (`organizationId`, `eventId`) REFERENCES `Event`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttendanceRevision` ADD CONSTRAINT `AttendanceRevision_organizationId_registrationId_fkey` FOREIGN KEY (`organizationId`, `registrationId`) REFERENCES `Registration`(`organizationId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
