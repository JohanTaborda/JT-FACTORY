CREATE TABLE `ajustes` (
	`clave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `consumo` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`fecha` text NOT NULL,
	`uso` text NOT NULL,
	`personaje_id` text,
	`modelo` text NOT NULL,
	`entrada` integer NOT NULL,
	`salida` integer NOT NULL,
	`cache_escritura` integer NOT NULL,
	`cache_lectura` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `consumo_fecha` ON `consumo` (`fecha`);--> statement-breakpoint
CREATE TABLE `conversaciones` (
	`id` text PRIMARY KEY NOT NULL,
	`personaje_id` text NOT NULL,
	`estado` text NOT NULL,
	`actualizada` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `conversaciones_personaje` ON `conversaciones` (`personaje_id`,`estado`);--> statement-breakpoint
CREATE TABLE `juntas` (
	`id` text PRIMARY KEY NOT NULL,
	`estado` text NOT NULL,
	`inicio` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `memorias` (
	`id` text PRIMARY KEY NOT NULL,
	`personaje_id` text NOT NULL,
	`importancia` integer NOT NULL,
	`fecha` text NOT NULL,
	`datos` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `memorias_personaje` ON `memorias` (`personaje_id`);