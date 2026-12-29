-- University of Peshawar — Campus Lost & Found MySQL Schema
-- Run this script in MySQL Workbench, phpMyAdmin, or mysql CLI if you prefer creating tables via SQL directly.
-- (Alternatively, Prisma creates these exact tables with: cd backend && npm run setup)

CREATE DATABASE IF NOT EXISTS `campus_lost_found`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `campus_lost_found`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(191) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `password` VARCHAR(255) NOT NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'STUDENT',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_key` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `locations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `zone` VARCHAR(80) NOT NULL DEFAULT 'UoP — Landmarks & Facilities',
  PRIMARY KEY (`id`),
  UNIQUE KEY `locations_name_key` (`name`),
  KEY `locations_zone_idx` (`zone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `items` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `type` VARCHAR(10) NOT NULL,
  `userId` INT NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `category` VARCHAR(40) NOT NULL,
  `brand` VARCHAR(80) NULL,
  `colors` TEXT NOT NULL,
  `description` TEXT NOT NULL,
  `private_details` TEXT NULL,
  `location` VARCHAR(120) NOT NULL,
  `date` DATETIME(3) NOT NULL,
  `photo_url` VARCHAR(255) NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `items_type_status_idx` (`type`, `status`),
  KEY `items_userId_idx` (`userId`),
  KEY `items_category_idx` (`category`),
  KEY `items_location_idx` (`location`),
  CONSTRAINT `items_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `claims` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `itemId` INT NOT NULL,
  `answers` TEXT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  `handover_code` VARCHAR(20) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `claims_userId_idx` (`userId`),
  KEY `claims_itemId_idx` (`itemId`),
  KEY `claims_status_idx` (`status`),
  CONSTRAINT `claims_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `claims_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `items` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `body` TEXT NOT NULL,
  `link` VARCHAR(255) NOT NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `notifications_userId_is_read_idx` (`userId`, `is_read`),
  CONSTRAINT `notifications_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Default University of Peshawar & Campus Area locations (98 locations across 8 zones)
INSERT INTO `locations` (`name`, `zone`) VALUES
  ('Main Gate (University of Peshawar)', 'UoP — Landmarks & Facilities'),
  ('Central Library', 'UoP — Landmarks & Facilities'),
  ('Administration Block', 'UoP — Landmarks & Facilities'),
  ('Old Academic Block', 'UoP — Landmarks & Facilities'),
  ('Senate Hall / Convocation Hall', 'UoP — Landmarks & Facilities'),
  ('Convo Lawn / Main Lawn', 'UoP — Landmarks & Facilities'),
  ('Masjid-e-Taqwa (University Mosque)', 'UoP — Landmarks & Facilities'),
  ('Student Cafeteria (Main)', 'UoP — Landmarks & Facilities'),
  ('Campus Bookshops & Market', 'UoP — Landmarks & Facilities'),
  ('Sports Complex & Grounds', 'UoP — Landmarks & Facilities'),
  ('University Post Office & Banks / ATMs', 'UoP — Landmarks & Facilities'),
  ('Botanical Garden', 'UoP — Landmarks & Facilities'),
  ('Campus Transport / Bus Stand', 'UoP — Landmarks & Facilities'),
  ('Main Parking Area', 'UoP — Landmarks & Facilities'),
  ('Department of Computer Science', 'UoP — Departments & Institutes'),
  ('Department of Electronics', 'UoP — Departments & Institutes'),
  ('Department of Mathematics', 'UoP — Departments & Institutes'),
  ('Department of Physics', 'UoP — Departments & Institutes'),
  ('Department of Chemistry', 'UoP — Departments & Institutes'),
  ('Department of Statistics', 'UoP — Departments & Institutes'),
  ('Department of Botany', 'UoP — Departments & Institutes'),
  ('Department of Zoology', 'UoP — Departments & Institutes'),
  ('Department of Biotechnology', 'UoP — Departments & Institutes'),
  ('Department of Pharmacy', 'UoP — Departments & Institutes'),
  ('Department of Environmental Sciences', 'UoP — Departments & Institutes'),
  ('Department of Geography', 'UoP — Departments & Institutes'),
  ('Department of Geology (NCE in Geology)', 'UoP — Departments & Institutes'),
  ('Centre of Excellence in Physical Chemistry', 'UoP — Departments & Institutes'),
  ('College of Law', 'UoP — Departments & Institutes'),
  ('Institute of Education & Research (IER)', 'UoP — Departments & Institutes'),
  ('Institute of Management Studies (IMS)', 'UoP — Departments & Institutes'),
  ('Quaid-e-Azam College of Commerce', 'UoP — Departments & Institutes'),
  ('Department of Economics', 'UoP — Departments & Institutes'),
  ('Department of English', 'UoP — Departments & Institutes'),
  ('Department of Urdu', 'UoP — Departments & Institutes'),
  ('Department of Pashto / Pashto Academy', 'UoP — Departments & Institutes'),
  ('Department of History', 'UoP — Departments & Institutes'),
  ('Department of Political Science', 'UoP — Departments & Institutes'),
  ('Department of International Relations', 'UoP — Departments & Institutes'),
  ('Department of Journalism & Mass Communication', 'UoP — Departments & Institutes'),
  ('Department of Psychology', 'UoP — Departments & Institutes'),
  ('Department of Sociology', 'UoP — Departments & Institutes'),
  ('Department of Archaeology', 'UoP — Departments & Institutes'),
  ('Department of Art & Design / Fine Arts', 'UoP — Departments & Institutes'),
  ('Department of Islamic Studies / Shaykh Zayed Islamic Centre', 'UoP — Departments & Institutes'),
  ('Department of Tourism & Hotel Management', 'UoP — Departments & Institutes'),
  ('College of Home Economics', 'UoP — Departments & Institutes'),
  ('Khyber Hostel (UoP)', 'UoP — Hostels'),
  ('Abbott Hostel', 'UoP — Hostels'),
  ('Shah Faisal Hostel', 'UoP — Hostels'),
  ('Jinnah Hostel', 'UoP — Hostels'),
  ('Waziristan Hostel', 'UoP — Hostels'),
  ('Gomal Hostel', 'UoP — Hostels'),
  ('Liaqat Hostel', 'UoP — Hostels'),
  ('Bibi Ayesha Girls Hostel', 'UoP — Hostels'),
  ('Fatima Jinnah Girls Hostel', 'UoP — Hostels'),
  ('International Hostel', 'UoP — Hostels'),
  ('KMC — Main Building', 'KMC, KCD & KTH'),
  ('KMC — Lecture Theatres', 'KMC, KCD & KTH'),
  ('KMC — Library', 'KMC, KCD & KTH'),
  ('KMC — Cafeteria & Lawn', 'KMC, KCD & KTH'),
  ('KMC — Hostels', 'KMC, KCD & KTH'),
  ('KCD — Main Building', 'KMC, KCD & KTH'),
  ('KCD — Dental Clinics / OPD', 'KMC, KCD & KTH'),
  ('KCD — Library & Lecture Halls', 'KMC, KCD & KTH'),
  ('KCD — Cafeteria', 'KMC, KCD & KTH'),
  ('KTH — Emergency & Main Gate', 'KMC, KCD & KTH'),
  ('KTH — OPD & Wards', 'KMC, KCD & KTH'),
  ('KTH — Pharmacy & Labs', 'KMC, KCD & KTH'),
  ('Islamia College — Main Gate', 'Islamia College Peshawar'),
  ('Islamia College — Heritage Building & Lawn', 'Islamia College Peshawar'),
  ('Islamia College — Central Library', 'Islamia College Peshawar'),
  ('Islamia College — Academic Blocks', 'Islamia College Peshawar'),
  ('Islamia College — Mosque', 'Islamia College Peshawar'),
  ('Islamia College — Cricket Ground', 'Islamia College Peshawar'),
  ('Islamia College — Cafeteria', 'Islamia College Peshawar'),
  ('Islamia College — Hostels', 'Islamia College Peshawar'),
  ('UET Peshawar — Main Gate', 'UET Peshawar'),
  ('UET Peshawar — Admin Block', 'UET Peshawar'),
  ('UET Peshawar — Central Library', 'UET Peshawar'),
  ('UET Peshawar — Engineering Departments', 'UET Peshawar'),
  ('UET Peshawar — Cafeteria', 'UET Peshawar'),
  ('UET Peshawar — Hostels', 'UET Peshawar'),
  ('UET Peshawar — Sports Ground', 'UET Peshawar'),
  ('Agriculture University — Main Gate', 'University of Agriculture Peshawar'),
  ('Agriculture University — Admin Block', 'University of Agriculture Peshawar'),
  ('Agriculture University — Central Library', 'University of Agriculture Peshawar'),
  ('Agriculture University — Academic Blocks', 'University of Agriculture Peshawar'),
  ('Agriculture University — Cafeteria', 'University of Agriculture Peshawar'),
  ('Agriculture University — Hostels', 'University of Agriculture Peshawar'),
  ('BRT — KTH / University of Peshawar Station', 'BRT & Nearby Campus Areas'),
  ('BRT — Islamia College Station', 'BRT & Nearby Campus Areas'),
  ('BRT — University Town Station', 'BRT & Nearby Campus Areas'),
  ('BRT — Board Bazar Station', 'BRT & Nearby Campus Areas'),
  ('University Town', 'BRT & Nearby Campus Areas'),
  ('Board Bazar', 'BRT & Nearby Campus Areas'),
  ('University Road (Campus Strip)', 'BRT & Nearby Campus Areas'),
  ('Old Jamrud Road / Campus Back Gate', 'BRT & Nearby Campus Areas')
ON DUPLICATE KEY UPDATE `zone` = VALUES(`zone`);

-- Note: Create admin user via `cd backend && npm run seed` or `npm run create-admin -- "Name" email@uop.edu.pk password`
-- so passwords are always securely bcrypt-hashed.
