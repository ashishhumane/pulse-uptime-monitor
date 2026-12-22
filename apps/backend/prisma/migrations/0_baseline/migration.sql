-- Preserve the existing collations, index names and stored monitor key.
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `email` varchar(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `password_hash` varchar(200) DEFAULT NULL,
  `google_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `display_name` varchar(64) DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `google_id` (`google_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `sessions` (
  `token` char(64) NOT NULL,
  `uid` int NOT NULL,
  `expires` bigint DEFAULT NULL,
  `device` varchar(200) DEFAULT '',
  PRIMARY KEY (`token`),
  KEY `expires` (`expires`),
  KEY `uid` (`uid`),
  CONSTRAINT `sessions_ibfk_1` FOREIGN KEY (`uid`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `monitors` (
  `id` int NOT NULL AUTO_INCREMENT,
  `url` varchar(700) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `period` int DEFAULT NULL,
  `due` bigint DEFAULT NULL,
  `status` varchar(10) DEFAULT 'Pending',
  `failures` int DEFAULT '0',
  `paused` tinyint(1) DEFAULT '0',
  `owner_id` int DEFAULT NULL,
  `settings` json DEFAULT NULL,
  `cert_expiry` bigint DEFAULT NULL,
  `cert_warn` tinyint(1) DEFAULT '0',
  `cursor_no` int unsigned DEFAULT '0',
  `last_manual` bigint DEFAULT '0',
  `check_key` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci GENERATED ALWAYS AS (concat(coalesce(json_unquote(json_extract(`settings`,_utf8mb4'$.kind')),_utf8mb4'HTTP'),_utf8mb4':',(case json_unquote(json_extract(`settings`,_utf8mb4'$.kind')) when _utf8mb4'TCP' then json_unquote(json_extract(`settings`,_utf8mb4'$.port')) when _utf8mb4'DNS' then json_unquote(json_extract(`settings`,_utf8mb4'$.record')) else coalesce(json_unquote(json_extract(`settings`,_utf8mb4'$.method')),_utf8mb4'GET') end))) STORED,
  PRIMARY KEY (`id`),
  UNIQUE KEY `owner_target` (`owner_id`,`url`,`check_key`),
  KEY `paused` (`paused`,`due`),
  CONSTRAINT `monitors_ibfk_1` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `heartbeats` (
  `mid` int NOT NULL,
  `token` char(64) DEFAULT NULL,
  `last_seen` bigint DEFAULT NULL,
  PRIMARY KEY (`mid`),
  UNIQUE KEY `token` (`token`),
  CONSTRAINT `heartbeats_ibfk_1` FOREIGN KEY (`mid`) REFERENCES `monitors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `probes` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `mid` int DEFAULT NULL,
  `ts` bigint DEFAULT NULL,
  `ok` tinyint(1) DEFAULT NULL,
  `ms` int DEFAULT NULL,
  `detail` varchar(100) DEFAULT NULL,
  `region` varchar(30) DEFAULT 'local',
  PRIMARY KEY (`id`),
  KEY `mid` (`mid`,`ts`),
  CONSTRAINT `probes_ibfk_1` FOREIGN KEY (`mid`) REFERENCES `monitors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `incidents` (
  `id` int NOT NULL AUTO_INCREMENT,
  `mid` int DEFAULT NULL,
  `opened` bigint DEFAULT NULL,
  `closed` bigint DEFAULT NULL,
  `manual` tinyint(1) DEFAULT '0',
  `title` varchar(120) DEFAULT '',
  `severity` varchar(16) DEFAULT 'Major',
  `assignee` varchar(100) DEFAULT '',
  `cause` varchar(1000) DEFAULT '',
  `acknowledged` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `mid` (`mid`),
  CONSTRAINT `incidents_ibfk_1` FOREIGN KEY (`mid`) REFERENCES `monitors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `notes` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `incident` int DEFAULT NULL,
  `ts` bigint DEFAULT NULL,
  `message` varchar(1500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `incident` (`incident`),
  CONSTRAINT `notes_ibfk_1` FOREIGN KEY (`incident`) REFERENCES `incidents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `alerts` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `mid` int DEFAULT NULL,
  `event_name` varchar(40) DEFAULT NULL,
  `detail` varchar(100) DEFAULT NULL,
  `ts` bigint DEFAULT NULL,
  `attempts` int DEFAULT '0',
  `next_try` bigint DEFAULT '0',
  `sent` bigint DEFAULT NULL,
  `channel` varchar(20) DEFAULT 'Email',
  PRIMARY KEY (`id`),
  KEY `mid` (`mid`),
  KEY `sent` (`sent`,`next_try`),
  CONSTRAINT `alerts_ibfk_1` FOREIGN KEY (`mid`) REFERENCES `monitors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `status_pages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uid` int NOT NULL,
  `slug` varchar(70) DEFAULT NULL,
  `published` tinyint(1) DEFAULT '0',
  `config` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slug` (`slug`),
  KEY `uid` (`uid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `subscriptions` (
  `page_id` int NOT NULL,
  `uid` int NOT NULL,
  PRIMARY KEY (`page_id`,`uid`),
  CONSTRAINT `subscriptions_ibfk_1` FOREIGN KEY (`page_id`) REFERENCES `status_pages` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `mail_jobs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `uid` int DEFAULT NULL,
  `page_id` int DEFAULT NULL,
  `mid` int DEFAULT NULL,
  `topic` varchar(50) DEFAULT NULL,
  `ts` bigint DEFAULT NULL,
  `attempts` int DEFAULT '0',
  `next_try` bigint DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `next_try` (`next_try`),
  KEY `page_id` (`page_id`),
  KEY `mid` (`mid`),
  CONSTRAINT `mail_jobs_ibfk_1` FOREIGN KEY (`page_id`) REFERENCES `status_pages` (`id`) ON DELETE CASCADE,
  CONSTRAINT `mail_jobs_ibfk_2` FOREIGN KEY (`mid`) REFERENCES `monitors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `billing` (
  `uid` int NOT NULL,
  `customer` varchar(128) DEFAULT NULL,
  `active` tinyint(1) DEFAULT '0',
  `checked` bigint DEFAULT '0',
  PRIMARY KEY (`uid`),
  UNIQUE KEY `customer` (`customer`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `pending_signup` (
  `email` varchar(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `challenge` char(36) DEFAULT NULL,
  `proof` char(64) DEFAULT NULL,
  `password_hash` varchar(200) DEFAULT NULL,
  `expires` bigint DEFAULT NULL,
  `attempts` int DEFAULT '0',
  PRIMARY KEY (`email`),
  UNIQUE KEY `challenge` (`challenge`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `reset_codes` (
  `uid` int NOT NULL,
  `proof` char(64) DEFAULT NULL,
  `expires` bigint DEFAULT NULL,
  `attempts` int DEFAULT '0',
  PRIMARY KEY (`uid`),
  CONSTRAINT `reset_codes_ibfk_1` FOREIGN KEY (`uid`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `preferences` (
  `uid` int NOT NULL,
  `sla` double DEFAULT '99.9',
  `frequency` varchar(16) DEFAULT NULL,
  `due` bigint DEFAULT NULL,
  PRIMARY KEY (`uid`),
  KEY `due` (`due`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
