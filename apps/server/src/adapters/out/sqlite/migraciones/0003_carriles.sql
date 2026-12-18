CREATE TABLE `corridas` (
	`id` text PRIMARY KEY NOT NULL,
	`estado` text NOT NULL,
	`inicio` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `corridas_estado` ON `corridas` (`estado`);--> statement-breakpoint
CREATE TABLE `peticiones` (
	`id` text PRIMARY KEY NOT NULL,
	`fecha` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `peticiones_fecha` ON `peticiones` (`fecha`);