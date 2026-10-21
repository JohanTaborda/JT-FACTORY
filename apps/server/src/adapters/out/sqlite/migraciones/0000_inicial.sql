CREATE TABLE `actividad` (
	`orden` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`fecha` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `actividad_id_unique` ON `actividad` (`id`);--> statement-breakpoint
CREATE TABLE `decisiones` (
	`id` text PRIMARY KEY NOT NULL,
	`estado` text NOT NULL,
	`creada` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `eventos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tipo` text NOT NULL,
	`fecha` text NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `prs` (
	`repo` text NOT NULL,
	`numero` integer NOT NULL,
	`datos` text NOT NULL,
	PRIMARY KEY(`repo`, `numero`)
);
