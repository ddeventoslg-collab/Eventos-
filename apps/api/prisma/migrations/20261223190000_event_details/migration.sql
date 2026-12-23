ALTER TABLE `Event`
  ADD COLUMN `description` TEXT NULL,
  ADD COLUMN `mode` ENUM('IN_PERSON','ONLINE','HYBRID') NOT NULL DEFAULT 'IN_PERSON',
  ADD COLUMN `location` VARCHAR(500) NULL,
  ADD COLUMN `capacity` INTEGER NULL,
  ADD CONSTRAINT `Event_capacity_positive` CHECK (`capacity` IS NULL OR `capacity` > 0),
  ADD CONSTRAINT `Event_dates_ordered` CHECK (`endsAt` IS NULL OR `startsAt` IS NULL OR `endsAt` > `startsAt`);
