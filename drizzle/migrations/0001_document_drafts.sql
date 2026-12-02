CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text NOT NULL,
	`title` text NOT NULL,
	`type` text NOT NULL,
	`slug` text NOT NULL,
	`theme` text DEFAULT 'default' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "documents_type" CHECK("documents"."type" in ('privacy-policy','terms-of-service','custom')),
	CONSTRAINT "documents_theme" CHECK("documents"."theme" in ('default','minimal','serif'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `documents_app_slug` ON `documents` (`app_id`,`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `documents_standard_type` ON `documents` (`app_id`,`type`) WHERE "documents"."type" <> 'custom';--> statement-breakpoint
CREATE TABLE `document_drafts` (
	`document_id` text PRIMARY KEY NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE cascade
);
