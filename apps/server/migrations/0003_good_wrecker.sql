ALTER TABLE `generation_jobs` ADD `parent_job_id` integer REFERENCES generation_jobs(id);--> statement-breakpoint
ALTER TABLE `generation_jobs` ADD `prompt_version` text;--> statement-breakpoint
ALTER TABLE `maps` ADD `spec` text;