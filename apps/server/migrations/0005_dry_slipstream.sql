ALTER TABLE `generation_jobs` ADD `attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `generation_jobs` ADD `last_error` text;