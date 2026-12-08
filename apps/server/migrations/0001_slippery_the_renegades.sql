CREATE TABLE `changesets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`world_id` integer NOT NULL,
	`seq` integer NOT NULL,
	`author_id` integer,
	`label` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`undoes` integer,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`world_id`) REFERENCES `worlds`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_changesets_world` ON `changesets` (`world_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `changesets_world_id_seq_unique` ON `changesets` (`world_id`,`seq`);--> statement-breakpoint
CREATE TABLE `revisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`changeset_id` integer NOT NULL,
	`table_name` text NOT NULL,
	`row_id` integer NOT NULL,
	`before` text,
	`after` text,
	FOREIGN KEY (`changeset_id`) REFERENCES `changesets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_revisions_changeset` ON `revisions` (`changeset_id`);--> statement-breakpoint
CREATE TABLE `worlds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`owner_id` integer,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `entities` ADD `world_id` integer REFERENCES worlds(id);--> statement-breakpoint
ALTER TABLE `entities` ADD `rev` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `generation_jobs` ADD `world_id` integer REFERENCES worlds(id);--> statement-breakpoint
ALTER TABLE `hexes` ADD `rev` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `maps` ADD `world_id` integer REFERENCES worlds(id);--> statement-breakpoint
ALTER TABLE `maps` ADD `rev` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `story_seeds` ADD `world_id` integer REFERENCES worlds(id);--> statement-breakpoint
ALTER TABLE `story_seeds` ADD `rev` integer DEFAULT 0 NOT NULL;