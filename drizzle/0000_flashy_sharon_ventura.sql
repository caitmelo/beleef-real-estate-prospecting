CREATE TABLE `prospecting_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`state` varchar(20) NOT NULL,
	`source` varchar(40) NOT NULL DEFAULT 'GarageSaleFinder',
	`startedAt` bigint NOT NULL,
	`finishedAt` bigint,
	`discovered` int NOT NULL DEFAULT 0,
	`processed` int NOT NULL DEFAULT 0,
	`verified` int NOT NULL DEFAULT 0,
	`cached` int NOT NULL DEFAULT 0,
	`cold` int NOT NULL DEFAULT 0,
	`errors` int NOT NULL DEFAULT 0,
	`message` text NOT NULL,
	CONSTRAINT `prospecting_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `prospects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`sourceKey` varchar(190) NOT NULL,
	`source` varchar(40) NOT NULL,
	`sourceUrl` text NOT NULL,
	`title` varchar(400) NOT NULL,
	`description` text NOT NULL,
	`suburb` varchar(120) NOT NULL,
	`rawAddress` varchar(400) NOT NULL DEFAULT '',
	`canonicalAddress` varchar(400),
	`publishedAt` bigint,
	`publicationBasis` varchar(40) NOT NULL,
	`publicationEvidence` varchar(300) NOT NULL DEFAULT '',
	`eventAt` bigint,
	`addressStatus` varchar(40) NOT NULL DEFAULT 'pending',
	`addressReason` varchar(400) NOT NULL DEFAULT '',
	`verifiedAt` bigint,
	`latitude` double,
	`longitude` double,
	`lga` varchar(120),
	`signalType` varchar(40) NOT NULL,
	`matchedKeywords` json NOT NULL,
	`signalReason` text NOT NULL,
	`stage` varchar(30) NOT NULL DEFAULT 'new',
	`listingStatus` varchar(30) NOT NULL DEFAULT 'unverified',
	`listingEvidenceUrl` text,
	`listingCheckedAt` bigint,
	`notes` text,
	`firstSeenAt` bigint NOT NULL,
	`lastCheckedAt` bigint NOT NULL,
	CONSTRAINT `prospects_id` PRIMARY KEY(`id`),
	CONSTRAINT `prospect_user_source` UNIQUE(`userId`,`sourceKey`)
);
--> statement-breakpoint
CREATE TABLE `prospecting_source_cache` (
	`cacheKey` varchar(190) NOT NULL,
	`payload` json NOT NULL,
	`fetchedAt` bigint NOT NULL,
	CONSTRAINT `prospecting_source_cache_cacheKey` PRIMARY KEY(`cacheKey`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` text,
	`email` varchar(320),
	`loginMethod` varchar(64),
	`role` enum('user','admin') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`)
);
--> statement-breakpoint
CREATE INDEX `run_user_time` ON `prospecting_runs` (`userId`,`startedAt`);--> statement-breakpoint
CREATE INDEX `prospect_user_date` ON `prospects` (`userId`,`publishedAt`);