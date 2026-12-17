CREATE TABLE `todos` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text(255) NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `todos_created_at_idx` ON `todos` (`created_at`);