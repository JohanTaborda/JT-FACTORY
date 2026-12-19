CREATE TABLE `hallazgos` (
	`id` text PRIMARY KEY NOT NULL,
	`estado` text NOT NULL,
	`fecha` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `hallazgos_estado` ON `hallazgos` (`estado`);--> statement-breakpoint
CREATE TABLE `issues` (
	`id` text PRIMARY KEY NOT NULL,
	`estado` text NOT NULL,
	`visto` text NOT NULL,
	`datos` text NOT NULL
);
