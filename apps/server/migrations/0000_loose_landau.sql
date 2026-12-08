CREATE TABLE `entities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`data` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `generation_jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`hex_id` integer,
	`params` text DEFAULT '{}' NOT NULL,
	`prompt` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`result` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`hex_id`) REFERENCES `hexes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `hexes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`map_id` integer NOT NULL,
	`q` integer NOT NULL,
	`r` integer NOT NULL,
	`terrain` text DEFAULT 'plains' NOT NULL,
	`revealed` integer DEFAULT false NOT NULL,
	`label` text,
	`notes` text DEFAULT '' NOT NULL,
	`dm_notes` text DEFAULT '' NOT NULL,
	`child_map_id` integer,
	`entity_id` integer,
	FOREIGN KEY (`map_id`) REFERENCES `maps`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`child_map_id`) REFERENCES `maps`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_hexes_map` ON `hexes` (`map_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `hexes_map_id_q_r_unique` ON `hexes` (`map_id`,`q`,`r`);--> statement-breakpoint
CREATE TABLE `maps` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`parent_hex_id` integer,
	FOREIGN KEY (`parent_hex_id`) REFERENCES `hexes`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `story_seeds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`map_id` integer,
	`hex_id` integer,
	`title` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`map_id`) REFERENCES `maps`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`hex_id`) REFERENCES `hexes`(`id`) ON UPDATE no action ON DELETE cascade
);
