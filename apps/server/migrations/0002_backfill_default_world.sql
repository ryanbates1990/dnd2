-- Custom data migration: put pre-existing rows into a default world.
-- A fresh database has no maps, so no world is created here (the seed creates one).
INSERT INTO `worlds` (`name`) SELECT 'The Known World' WHERE EXISTS (SELECT 1 FROM `maps`);--> statement-breakpoint
UPDATE `maps` SET `world_id` = (SELECT MIN(`id`) FROM `worlds`) WHERE `world_id` IS NULL;--> statement-breakpoint
UPDATE `entities` SET `world_id` = (SELECT MIN(`id`) FROM `worlds`) WHERE `world_id` IS NULL AND EXISTS (SELECT 1 FROM `worlds`);--> statement-breakpoint
UPDATE `story_seeds` SET `world_id` = (SELECT MIN(`id`) FROM `worlds`) WHERE `world_id` IS NULL AND EXISTS (SELECT 1 FROM `worlds`);--> statement-breakpoint
UPDATE `generation_jobs` SET `world_id` = (SELECT MIN(`id`) FROM `worlds`) WHERE `world_id` IS NULL AND EXISTS (SELECT 1 FROM `worlds`);
