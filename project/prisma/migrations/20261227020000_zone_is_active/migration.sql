-- Add active/inactive status flag to carrier zone mappings
ALTER TABLE `Zone` ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true;
