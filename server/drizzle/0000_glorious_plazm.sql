CREATE TABLE `connectors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`apiKey` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`lastSyncAt` text,
	`lastError` text
);
--> statement-breakpoint
CREATE TABLE `episodes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`titleId` integer NOT NULL,
	`season` integer NOT NULL,
	`episode` integer NOT NULL,
	`name` text NOT NULL,
	`airDate` text,
	`removed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`titleId`) REFERENCES `titles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `episodes_title_season_episode_uq` ON `episodes` (`titleId`,`season`,`episode`);--> statement-breakpoint
CREATE TABLE `offers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`titleId` integer NOT NULL,
	`priceSourceId` integer NOT NULL,
	`store` text NOT NULL,
	`listingTitle` text NOT NULL,
	`format` text NOT NULL,
	`condition` text,
	`priceMinor` integer NOT NULL,
	`currency` text NOT NULL,
	`country` text NOT NULL,
	`url` text NOT NULL,
	`coverage` text,
	`confidence` text NOT NULL,
	`userConfirmed` integer DEFAULT false NOT NULL,
	`fetchedAt` text NOT NULL,
	FOREIGN KEY (`titleId`) REFERENCES `titles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`priceSourceId`) REFERENCES `price_sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `price_sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`enabled` integer NOT NULL,
	`config` text NOT NULL,
	`lastSuccessAt` text,
	`lastError` text,
	`lastErrorAt` text
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`physicalMin` text,
	`digitalMin` text,
	`isDefault` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `purchase_episodes` (
	`purchaseId` integer NOT NULL,
	`episodeId` integer NOT NULL,
	PRIMARY KEY(`purchaseId`, `episodeId`),
	FOREIGN KEY (`purchaseId`) REFERENCES `purchases`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`episodeId`) REFERENCES `episodes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `purchases` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`titleId` integer NOT NULL,
	`format` text NOT NULL,
	`store` text,
	`pricePaidMinor` integer,
	`currency` text,
	`purchasedAt` text,
	`notes` text,
	`offerId` integer,
	`createdAt` text NOT NULL,
	FOREIGN KEY (`titleId`) REFERENCES `titles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `title_links` (
	`titleId` integer NOT NULL,
	`connectorId` integer NOT NULL,
	`arrId` integer NOT NULL,
	PRIMARY KEY(`titleId`, `connectorId`),
	FOREIGN KEY (`titleId`) REFERENCES `titles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`connectorId`) REFERENCES `connectors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `titles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`year` integer,
	`tmdbId` integer,
	`tvdbId` integer,
	`imdbId` text,
	`profileId` integer,
	`removedFromArr` integer DEFAULT false NOT NULL,
	`pricesFetchedAt` text,
	FOREIGN KEY (`profileId`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `titles_tmdb_movie_uq` ON `titles` (`tmdbId`) WHERE "titles"."kind" = 'movie';--> statement-breakpoint
CREATE UNIQUE INDEX `titles_tvdb_series_uq` ON `titles` (`tvdbId`) WHERE "titles"."kind" = 'series';