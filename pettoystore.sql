-- ============================================================================
-- DATABASE EXPORT: `fyp_ai` (PetToy Store Malaysia)
-- Fully Normalized Relational Schema & Seed Data for phpMyAdmin
-- Generated: 2026-11-09 07:54:39
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `fyp_ai` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `fyp_ai`;

-- ----------------------------------------------------------------------------
-- Table structure for `admsta` (Administrators & Staff Only)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `roles`;
DROP TABLE IF EXISTS `admsta`;
CREATE TABLE `admsta` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `email` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  `role` varchar(20) NOT NULL DEFAULT 'staff',
  `firstName` varchar(50) DEFAULT '',
  `lastName` varchar(50) DEFAULT '',
  `phoneExt` varchar(10) DEFAULT '+60',
  `phone` varchar(20) DEFAULT NULL,
  `add1` text DEFAULT NULL,
  `city` varchar(50) DEFAULT '',
  `state` varchar(50) DEFAULT '',
  `zip` varchar(20) DEFAULT '',
  `country` varchar(50) DEFAULT 'Malaysia',
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `idx_admsta_role` (`role`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `admsta`
INSERT INTO `admsta` (`id`, `email`, `password`, `role`, `firstName`, `lastName`, `phoneExt`, `phone`, `add1`, `city`, `state`, `zip`, `country`, `created_at`, `updated_at`) VALUES
('1', 'admin@reptilestore.com', '$2y$10$gHBSqmg.6c1sGwjGT/o80eCkCE.IM4OIfiO4FrPfMo7BJ1WZxsRZW', 'admin', 'Store', 'Admin', '+60', NULL, NULL, '', '', '', 'Malaysia', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('2', 'staff@reptilestore.com', '$2y$10$dLzrzFULklLkymmFmR5bqOQXmpTCn3MaDruTJ9BUB4c3DXsUOsyAS', 'staff', 'PetToy', 'Staff', '+60', NULL, NULL, '', '', '', 'Malaysia', '2026-10-21 11:26:59', '2026-11-09 14:53:28'),
('4', 'admin@system.com', '$2y$10$bT7DOhfMZNgYkWFhk0bVXeiWW8ZjL0buDldtkbRyn0dqzoz2jlwQO', 'admin', 'Admin', '', '+60', NULL, NULL, '', '', '', 'Malaysia', '2026-10-21 11:26:59', '2026-10-21 11:26:59');

-- ----------------------------------------------------------------------------
-- Table structure for `users` (Customers Only)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `email` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  `role` varchar(20) NOT NULL DEFAULT 'customer',
  `firstName` varchar(50) DEFAULT '',
  `lastName` varchar(50) DEFAULT '',
  `phoneExt` varchar(10) DEFAULT '+60',
  `phone` varchar(20) DEFAULT NULL,
  `add1` text DEFAULT NULL,
  `city` varchar(50) DEFAULT '',
  `state` varchar(50) DEFAULT '',
  `zip` varchar(20) DEFAULT '',
  `country` varchar(50) DEFAULT 'Malaysia',
  `loyalty_points` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `cart` longtext DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `users`
INSERT INTO `users` (`id`, `email`, `password`, `role`, `firstName`, `lastName`, `phoneExt`, `phone`, `add1`, `city`, `state`, `zip`, `country`, `created_at`, `updated_at`, `cart`) VALUES
('3', 'customer@reptilestore.com', '$2y$10$6cFiVLxZWjVIDP/S6xsJ6ukPbbsLWI4hrE6oAhw7zWSWtby8kaGIy', 'customer', 'PetToy', 'Shopper', '+60', NULL, NULL, '', '', '', 'Malaysia', '2026-10-21 11:26:59', '2026-11-09 14:53:28', NULL),
('5', 'customer@example.com', '$2y$10$2ipqsXVp9bszJWK3IrBQ5.PN4h0cq5SW5gRL.446lCmt1H8AMNvFK', 'customer', 'Test', 'Customer', '+60', NULL, NULL, '', '', '', 'Malaysia', '2026-10-21 11:26:59', '2026-10-21 11:26:59', NULL),
('6', 'test@gmail.com', '$2y$10$ntEe9keSwoKfV511sWBunuvIJshLLzNu8DJmnSB1uAvIX8PeNVzly', 'customer', 'Test', '', '+60', NULL, NULL, '', '', '', 'Malaysia', '2026-10-21 11:26:59', '2026-10-21 11:26:59', NULL);

-- ----------------------------------------------------------------------------
-- Table structure for `categories`
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `categories`;
CREATE TABLE `categories` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `description` text DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `categories`
INSERT INTO `categories` (`id`, `name`, `description`) VALUES
('1', 'Chew & Teething Toys', 'Durable natural rubber chews, dental teething rings, and tough nylon bones'),
('2', 'Plush & Squeaky Toys', 'Super soft cuddle plushies, reinforced squeakers, and crinkle companions'),
('3', 'Interactive & Puzzle Toys', 'Mental stimulation treat mazes, slow feeder puzzles, and smart tumble balls'),
('4', 'Cat Wands & Feather Chasers', 'Telescopic teaser wands, spinning flutter toys, and catnip-infused kickers'),
('5', 'Balls, Ropes & Fetch Toys', 'Heavy-duty cotton tug ropes, bouncy rubber tennis balls, and outdoor flying discs');

-- ----------------------------------------------------------------------------
-- Table structure for `products`
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `products`;
CREATE TABLE `products` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(150) NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `stock` int(11) NOT NULL,
  `category_id` int(11) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `image` longtext DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_products_category` (`category_id`),
  KEY `idx_products_stock` (`stock`)
) ENGINE=InnoDB AUTO_INCREMENT=23 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `products`
INSERT INTO `products` (`id`, `name`, `price`, `stock`, `category_id`, `description`, `image`, `created_at`, `updated_at`) VALUES
('1', 'Ultra-Durable Rubber KONG Chew', '45.00', '18', '1', 'Heavy-duty puncture-resistant natural rubber treat-dispensing chew toy. Perfect for strong chewers.', 'https://images.unsplash.com/photo-1576201836106-db1758fd1c97?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-22 13:01:54'),
('2', 'Dental Ridge Teething Bone', '28.00', '24', '1', 'Textured dental bristles and massage nubs clean teeth and soothe gums while dogs chew.', 'https://images.unsplash.com/photo-1545249390-6bdfa286032f?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('3', 'Braided Cotton Rope Tug (3-Knot)', '22.00', '35', '5', '100% natural braided cotton fibers provide gentle flossing action during interactive tug games.', 'https://images.unsplash.com/photo-1541599540903-216a46ca1dc0?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('4', 'Squeaky Plush Duck with Crinkle Wings', '32.00', '15', '2', 'Double-stitched reinforced seams with internal squeaker and noisy crinkle paper lining.', 'https://images.unsplash.com/photo-1522069169874-c58ec4b76be5?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('5', 'Interactive Treat Maze Puzzle Board', '58.00', '12', '3', 'Level 2 mental stimulation puzzle with slide blocks and spinning discs for treat hunting.', 'https://images.unsplash.com/photo-1520302630591-fd1c66edc19d?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('6', 'Telescopic Feather Wand with Bell', '24.00', '40', '4', 'Extendable carbon-fiber cat wand featuring natural bird feathers and acoustic jingle bell.', 'https://images.unsplash.com/photo-1535591273668-578e31182c4f?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('7', 'Catnip-Infused Kick Stick Plush', '19.50', '45', '4', 'Stuffed with 100% organic Canadian catnip and crinkle filling for active bunny-kicking fun.', 'https://images.unsplash.com/photo-1425082661705-1834bfd09dca?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('8', 'High-Bounce Felt Tennis Balls (3-Pack)', '18.00', '60', '5', 'Non-abrasive pet-safe felt covering protects tooth enamel during intense fetch sessions.', 'https://images.unsplash.com/photo-1548767797-d8c844163c4c?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('9', 'Soft-Edge Aerobic Fetch Flyer Disc', '35.00', '20', '5', 'Flexible buoyant rubber disc that flies stable and floats easily in water pools and lakes.', 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('10', 'Snuffle Foraging Mat for Dogs', '49.00', '16', '3', 'Multi-layer polar fleece mat encouraging natural scent tracking, slowing down fast eaters.', 'https://images.unsplash.com/photo-1589924691995-400dc9ecc119?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('11', 'Smart Electronic Laser Tumbler Ball', '52.00', '22', '3', 'USB rechargeable 360-degree self-rolling sphere with randomized LED red dot pattern.', 'https://images.unsplash.com/photo-1576201836106-db1758fd1c97?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('12', 'TPR Spiky Dental Treat Ball', '26.00', '30', '1', 'Elastic thermoplastic rubber ball with treat-gripping grooves for dental cleaning.', 'https://images.unsplash.com/photo-1545249390-6bdfa286032f?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('13', 'Collapsible 3-Way Cat Play Tunnel', '38.00', '14', '4', 'Spacious peek-a-boo crinkle tunnel with hanging fuzzy ball, folds flat for storage.', 'https://images.unsplash.com/photo-1541599540903-216a46ca1dc0?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('14', 'Natural Apple Wood Small Pet Chews', '16.00', '50', '1', 'Sun-dried organic apple wood twigs and loofah slices to prevent rodent incisor overgrowth.', 'https://images.unsplash.com/photo-1425082661705-1834bfd09dca?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('15', 'Silent Bearing Exercise Wheel (20cm)', '42.00', '15', '3', 'Ultra-quiet dual ball-bearing running wheel for hamsters, gerbils, and small critters.', 'https://images.unsplash.com/photo-1548767797-d8c844163c4c?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('16', 'Squeaky Plush Hedgehog Buddy', '29.00', '25', '2', 'Ultra-soft faux-fur squeaker hedgehog with double-lined ripstop mesh backing.', 'https://images.unsplash.com/photo-1522069169874-c58ec4b76be5?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('17', 'Suction Window Spring Teaser Mouse', '21.00', '30', '4', 'Heavy-duty suction base anchors to windows or tiles with a bouncing plush mouse lure.', 'https://images.unsplash.com/photo-1535591273668-578e31182c4f?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('18', 'Extreme Chewer Textured Antler Replica', '39.00', '18', '1', 'Real deer antler replica made of safe food-grade nylon that never splinters or cracks.', 'https://images.unsplash.com/photo-1576201836106-db1758fd1c97?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('19', 'Interactive Wobble Treat Dispenser', '34.00', '28', '3', 'Weighted balance tumbler wobbles and rocks unpredictably, dropping treats as pets paw it.', 'https://images.unsplash.com/photo-1520302630591-fd1c66edc19d?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('20', 'Glow-in-the-Dark Twilight Fetch Ball', '25.00', '32', '5', 'High-visibility luminescent rubber charges under light for night-time park fetch games.', 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('21', 'Multi-Squeaker Canvas Octopus', '36.00', '20', '2', 'No-stuffing plush with 8 flexible squeaking tentacles that withstand vigorous thrashing.', 'https://images.unsplash.com/photo-1589924691995-400dc9ecc119?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59'),
('22', 'Sisal Scratching Post with Spring Pompom', '48.00', '12', '4', 'Solid wood base wrapped in natural sisal scratching rope with a bouncy swatting pompom.', 'https://images.unsplash.com/photo-1545249390-6bdfa286032f?w=500&auto=format&fit=crop&q=80', '2026-10-21 11:26:59', '2026-10-21 11:26:59');

-- ----------------------------------------------------------------------------
-- Table structure for `orders`
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `date` datetime DEFAULT current_timestamp(),
  `total` decimal(10,2) NOT NULL,
  `points_redeemed` int(11) NOT NULL DEFAULT 0,
  `points_discount` decimal(10,2) NOT NULL DEFAULT 0.00,
  `points_earned` int(11) NOT NULL DEFAULT 0,
  `status` varchar(50) NOT NULL DEFAULT 'Processing',
  `paymentName` varchar(100) NOT NULL,
  `fulfillment_type` varchar(20) NOT NULL DEFAULT 'delivery',
  `shipping_name` varchar(100) NOT NULL,
  `shipping_phone` varchar(30) NOT NULL,
  `shipping_address` text NOT NULL,
  `shipping_city` varchar(100) NOT NULL,
  `shipping_state` varchar(100) NOT NULL,
  `shipping_postcode` varchar(20) NOT NULL,
  `shipping_fee` decimal(10,2) NOT NULL DEFAULT 8.00,
  `tracking_number` varchar(100) DEFAULT NULL,
  `courier` varchar(50) DEFAULT 'J&T Express',
  `items` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`items`)),
  `pickup_date` varchar(20) DEFAULT NULL,
  `pickup_time` varchar(50) DEFAULT NULL,
  `pickup_token` varchar(30) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `pickup_token` (`pickup_token`),
  KEY `idx_orders_user` (`user_id`),
  KEY `idx_orders_status` (`status`),
  KEY `idx_orders_date` (`date`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `orders`
INSERT INTO `orders` (`id`, `user_id`, `date`, `total`, `status`, `paymentName`, `fulfillment_type`, `shipping_name`, `shipping_phone`, `shipping_address`, `shipping_city`, `shipping_state`, `shipping_postcode`, `shipping_fee`, `tracking_number`, `courier`, `items`, `pickup_date`, `pickup_time`, `pickup_token`) VALUES
('1', '3', '2026-10-20 11:26:59', '109.18', 'Shipped', 'Alice Tan', 'delivery', 'Alice Tan', '+60 12-345 6789', 'No. 18, Jalan Hang Tuah, Taman Melaka Raya', 'Melaka', 'Melaka', '75000', '0.00', 'JT-MY-89214710', 'J&T Express', '[{\"id\":\"1\",\"name\":\"Ultra-Durable Rubber KONG Chew\",\"price\":45,\"quantity\":1},{\"id\":\"5\",\"name\":\"Interactive Treat Maze Puzzle Board\",\"price\":58,\"quantity\":1}]', NULL, NULL, NULL),
('2', '3', '2026-10-21 11:26:59', '89.04', 'Processing', 'Benny Wong', 'delivery', 'Benny Wong', '+60 16-789 1234', 'B-12-05, Residensi Damansara, Jalan Universiti', 'Petaling Jaya', 'Selangor', '47300', '0.00', 'JT-MY-99120341', 'J&T Express', '[{\"id\":\"4\",\"name\":\"Squeaky Plush Duck with Crinkle Wings\",\"price\":32,\"quantity\":1},{\"id\":\"6\",\"name\":\"Telescopic Feather Wand with Bell\",\"price\":24,\"quantity\":1},{\"id\":\"2\",\"name\":\"Dental Ridge Teething Bone\",\"price\":28,\"quantity\":1}]', NULL, NULL, NULL);

-- ----------------------------------------------------------------------------
-- Table structure for `order_items`
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `order_items`;
CREATE TABLE `order_items` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `order_id` int(11) NOT NULL,
  `product_id` int(11) NOT NULL,
  `quantity` int(11) NOT NULL,
  `unit_price` decimal(10,2) NOT NULL,
  `subtotal` decimal(10,2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order` (`order_id`),
  KEY `idx_order_items_product` (`product_id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `order_items`
INSERT INTO `order_items` (`id`, `order_id`, `product_id`, `quantity`, `unit_price`, `subtotal`) VALUES
('1', '1', '1', '1', '45.00', '45.00'),
('2', '1', '5', '1', '58.00', '58.00'),
('3', '2', '4', '1', '32.00', '32.00'),
('4', '2', '6', '1', '24.00', '24.00'),
('5', '2', '2', '1', '28.00', '28.00');

-- ----------------------------------------------------------------------------
-- Table structure for `comments`
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `comments`;
CREATE TABLE `comments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `product_id` int(11) NOT NULL,
  `user_id` int(11) DEFAULT NULL,
  `title` varchar(150) NOT NULL,
  `body` text NOT NULL,
  `rating` tinyint(1) DEFAULT 5,
  `date` datetime DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_comments_product` (`product_id`),
  KEY `idx_comments_user` (`user_id`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table `comments`
INSERT INTO `comments` (`id`, `product_id`, `user_id`, `title`, `body`, `rating`, `date`) VALUES
('1', '1', '3', 'Super Tough & Indestructible!', 'Our golden retriever usually destroys rubber chews in minutes, but this KONG toy has lasted for weeks! Perfect for peanut butter treats.', '5', '2026-10-18 14:20:00'),
('2', '5', '5', 'Great Brain Gym for Active Dogs', 'My beagle loves sliding the circular tiles to find his kibble. Keeps him focused and mentally engaged for 30 minutes straight!', '5', '2026-10-19 10:15:00'),
('3', '6', '6', 'My cats go wild for this wand!', 'The telescopic wand gives fantastic reach across the room and the feathers mimic real flight. Both my cats leap around chasing it.', '5', '2026-10-20 16:45:00'),
('4', '8', '3', 'High bounce and gentle on teeth', 'Special non-abrasive felt doesn\'t grind dog teeth down like regular tennis balls. Highly visible neon felt and great bounce on grass.', '5', '2026-10-21 09:30:00');

-- ----------------------------------------------------------------------------
-- Table structure for `inquiries`
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS `inquiry_messages`;
DROP TABLE IF EXISTS `inquiries`;
CREATE TABLE `inquiries` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `message` text NOT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'Unsolved',
  `last_staff_reply_at` datetime DEFAULT NULL,
  `last_customer_reply_at` datetime DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_inquiries_status` (`status`),
  KEY `idx_inquiries_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Table structure for `inquiry_messages`
-- ----------------------------------------------------------------------------
CREATE TABLE `inquiry_messages` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `inquiry_id` int(11) NOT NULL,
  `sender_type` varchar(20) NOT NULL,
  `sender_name` varchar(100) NOT NULL DEFAULT '',
  `message` text NOT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_inq_msg_inquiry` (`inquiry_id`),
  CONSTRAINT `fk_inq_msg_inquiry` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- Table structure for `loyalty_transactions`
-- ----------------------------------------------------------------------------
CREATE TABLE `loyalty_transactions` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `order_id` int(11) DEFAULT NULL,
  `points_change` int(11) NOT NULL,
  `description` varchar(255) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_loyalty_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_loyalty_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
