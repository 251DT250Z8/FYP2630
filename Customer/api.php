<?php
define('PETTOY_SUB_API', true);
require_once __DIR__ . '/../api.php';

// Ensure the caller is logged in with a customer account (`users` table)
function requireCustomer($pdo, $input) {
    $authUser = requireAuth($pdo, $input);
    if (($authUser['account_type'] ?? 'users') !== 'users') {
        echo json_encode(["success" => false, "error" => "Customer account required."]);
        exit();
    }
    return $authUser;
}

try {
    // Handle shared actions first (`getAll`, `checkAuth`, `logout`, `submitContact`)
    if (handleSharedApiAction($pdo, $action, $input)) {
        exit();
    }

    switch ($action) {
        // Save customer profile edits (name, +60 phone, Malaysia address, password)
        case 'updateProfile':
            handleProfileUpdateShared($pdo, $input);
            break;

        // Load saved shopping cart JSON from `users.cart`
        case 'getCart':
            $authUser = requireCustomer($pdo, $input);
            $stmt = $pdo->prepare("SELECT cart FROM users WHERE id = ?");
            $stmt->execute([$authUser['id']]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            echo json_encode(["success" => true, "cart" => (!empty($row['cart']) ? json_decode($row['cart']) : [])]);
            break;

        // Save shopping cart JSON to `users.cart`
        case 'updateCart':
            $authUser = requireCustomer($pdo, $input);
            $cartItems = is_array($input['cart'] ?? null) ? $input['cart'] : [];
            $stmt = $pdo->prepare("UPDATE users SET cart = ? WHERE id = ?");
            $stmt->execute([json_encode($cartItems), $authUser['id']]);
            echo json_encode(["success" => true]);
            break;

        // Place order inside a DB transaction: lock & deduct stock, apply 100,000-pt = RM10 discount, award 1 pt/RM0.01
        case 'addOrder':
            $authUser = requireCustomer($pdo, $input);
            $o = $input['order'] ?? [];
            $items = $o['items'] ?? [];

            if (empty($items) || !is_array($items)) {
                echo json_encode(["success" => false, "error" => "Order must contain at least one item."]);
                break;
            }

            $trackingRef = 'JT-MY-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
            $shippingName = trim($o['shipping_name'] ?? $o['paymentName'] ?? '');
            $shippingPhone = trim($o['shipping_phone'] ?? '');
            $shippingAddress = trim($o['shipping_address'] ?? '');
            $shippingCity = trim($o['shipping_city'] ?? '');
            $shippingState = trim($o['shipping_state'] ?? 'Melaka');
            $shippingPostcode = trim($o['shipping_postcode'] ?? '');
            $trackingNumber = !empty($o['tracking_number']) ? trim($o['tracking_number']) : $trackingRef;
            $courier = trim($o['courier'] ?? 'J&T Express');

            if ($shippingName === '' || $shippingPhone === '' || $shippingAddress === '' || $shippingCity === '' || $shippingPostcode === '') {
                echo json_encode(["success" => false, "error" => "Incomplete delivery address or contact details."]);
                break;
            }

            $pdo->beginTransaction();
            try {
                $verifiedItems = [];
                $subtotal = 0.0;

                $lockStmt = $pdo->prepare("SELECT id, name, price, stock FROM products WHERE id = ? FOR UPDATE");
                $decStmt = $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?");

                foreach ($items as $item) {
                    $prodId = intval($item['id'] ?? 0);
                    $qty = intval($item['quantity'] ?? 0);
                    if ($prodId <= 0 || $qty <= 0) {
                        throw new Exception("Invalid item quantity in cart.");
                    }

                    $lockStmt->execute([$prodId]);
                    $prod = $lockStmt->fetch(PDO::FETCH_ASSOC);
                    if (!$prod) {
                        throw new Exception("One of the products in your cart is no longer available.");
                    }
                    if (intval($prod['stock']) < $qty) {
                        throw new Exception("Insufficient stock for \"" . $prod['name'] . "\" (only " . intval($prod['stock']) . " left).");
                    }

                    $unitPrice = floatval($prod['price']);
                    $subtotal += $unitPrice * $qty;
                    $verifiedItems[] = [
                        'id' => (string)$prodId,
                        'name' => $prod['name'],
                        'price' => $unitPrice,
                        'quantity' => $qty
                    ];

                    $decStmt->execute([$qty, $prodId]);
                }

                $shippingFee = $subtotal >= 150.0 ? 0.00 : 6.50;
                $grossTotal = round($subtotal + ($subtotal * 0.06) + $shippingFee, 2);

                // Loyalty points redemption (100,000 pts = RM10.00 off) & earning (1 pt per RM0.01 spent)
                $uLockStmt = $pdo->prepare("SELECT loyalty_points FROM users WHERE id = ? FOR UPDATE");
                $uLockStmt->execute([$authUser['id']]);
                $availPoints = max(0, intval($uLockStmt->fetchColumn() ?: 0));

                $requestedBlocks = max(0, intdiv(intval($o['points_redeemed'] ?? 0), 100000));
                $maxBlocksByBalance = intdiv($availPoints, 100000);
                $maxBlocksByTotal = (int)floor($grossTotal / 10.0);
                $appliedBlocks = min($requestedBlocks, $maxBlocksByBalance, $maxBlocksByTotal);

                $pointsRedeemed = $appliedBlocks * 100000;
                $pointsDiscount = round($appliedBlocks * 10.00, 2);
                $finalTotal = max(0.00, round($grossTotal - $pointsDiscount, 2));
                $pointsEarned = (int)round($finalTotal * 100);

                $stmt = $pdo->prepare("INSERT INTO orders (user_id, total, points_redeemed, points_discount, points_earned, status, paymentName, fulfillment_type, shipping_name, shipping_phone, shipping_address, shipping_city, shipping_state, shipping_postcode, shipping_fee, tracking_number, courier, items) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $stmt->execute([
                    $authUser['id'],
                    $finalTotal,
                    $pointsRedeemed,
                    $pointsDiscount,
                    $pointsEarned,
                    'Processing',
                    $shippingName,
                    'delivery',
                    $shippingName,
                    $shippingPhone,
                    $shippingAddress,
                    $shippingCity,
                    $shippingState,
                    $shippingPostcode,
                    $shippingFee,
                    $trackingNumber,
                    $courier,
                    json_encode($verifiedItems)
                ]);
                $orderId = $pdo->lastInsertId();

                $itemStmt = $pdo->prepare("INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal) VALUES (?, ?, ?, ?, ?)");
                foreach ($verifiedItems as $vi) {
                    $itemStmt->execute([$orderId, intval($vi['id']), $vi['quantity'], $vi['price'], $vi['quantity'] * $vi['price']]);
                }

                $newPoints = max(0, $availPoints - $pointsRedeemed + $pointsEarned);
                $pdo->prepare("UPDATE users SET cart = '[]', loyalty_points = ? WHERE id = ?")->execute([$newPoints, $authUser['id']]);

                $ltIns = $pdo->prepare("INSERT INTO loyalty_transactions (user_id, order_id, points_change, description) VALUES (?, ?, ?, ?)");
                if ($pointsRedeemed > 0) {
                    $ltIns->execute([$authUser['id'], $orderId, -$pointsRedeemed, "Redeemed for RM" . number_format($pointsDiscount, 2) . " off on Order #$orderId"]);
                }
                if ($pointsEarned > 0) {
                    $ltIns->execute([$authUser['id'], $orderId, $pointsEarned, "Earned from Order #$orderId (RM" . number_format($finalTotal, 2) . ")"]);
                }

                $pdo->commit();

                echo json_encode([
                    "success" => true,
                    "order_id" => $orderId,
                    "tracking_number" => $trackingNumber,
                    "courier" => $courier,
                    "stockDecremented" => true,
                    "points_redeemed" => $pointsRedeemed,
                    "points_discount" => $pointsDiscount,
                    "points_earned" => $pointsEarned,
                    "new_loyalty_points" => $newPoints
                ]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'updateProductStock':
            requireStaffOrAdmin($pdo, $input);
            $qty = max(0, intval($input['qty'] ?? 0));
            $stmt = $pdo->prepare("UPDATE products SET stock = GREATEST(0, stock - ?) WHERE id = ?");
            $stmt->execute([$qty, $input['id']]);
            echo json_encode(["success" => true]);
            break;

        case 'addComment':
            $authUser = requireCustomer($pdo, $input);
            $c = $input['comment'] ?? [];
            $prodId = intval($c['product_id'] ?? 0);
            $title = trim($c['title'] ?? '');
            $body = trim($c['body'] ?? '');
            $rating = max(1, min(5, intval($c['rating'] ?? 5)));

            if ($prodId <= 0 || $title === '' || $body === '') {
                echo json_encode(["success" => false, "error" => "Product, review title, and review content are required."]);
                break;
            }

            $chkProd = $pdo->prepare("SELECT id FROM products WHERE id = ?");
            $chkProd->execute([$prodId]);
            if ($chkProd->rowCount() === 0) {
                echo json_encode(["success" => false, "error" => "Product not found."]);
                break;
            }

            $stmt = $pdo->prepare("INSERT INTO comments (product_id, user_id, title, body, rating) VALUES (?, ?, ?, ?, ?)");
            $stmt->execute([$prodId, $authUser['id'], $title, $body, $rating]);
            echo json_encode(["success" => true]);
            break;

        case 'submitContact':
            handleContactSubmissionShared($pdo, $input);
            break;

        // Customer confirms a 'Shipped' order has arrived -> sets status to 'Delivered'
        case 'confirmDelivery':
            $authUser = requireCustomer($pdo, $input);
            $orderId = intval($input['order_id'] ?? ($input['id'] ?? 0));
            if ($orderId <= 0) {
                echo json_encode(["success" => false, "error" => "Invalid order ID."]);
                break;
            }
            $stmt = $pdo->prepare("SELECT id, user_id, status FROM orders WHERE id = ?");
            $stmt->execute([$orderId]);
            $ord = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$ord || (string)$ord['user_id'] !== (string)$authUser['id']) {
                echo json_encode(["success" => false, "error" => "Order not found."]);
                break;
            }
            if (strcasecmp(trim((string)$ord['status']), 'Shipped') !== 0) {
                echo json_encode(["success" => false, "error" => "Only shipped orders can be confirmed as delivered."]);
                break;
            }
            $pdo->prepare("UPDATE orders SET status = 'Delivered' WHERE id = ?")->execute([$orderId]);
            echo json_encode(["success" => true, "status" => "Delivered"]);
            break;

        // Customer cancels a 'Processing' order -> restores product stock and reverses loyalty points
        case 'cancelOrder':
            $authUser = requireCustomer($pdo, $input);
            $orderId = intval($input['order_id'] ?? ($input['id'] ?? 0));
            if ($orderId <= 0) {
                echo json_encode(["success" => false, "error" => "Invalid order ID."]);
                break;
            }
            $pdo->beginTransaction();
            try {
                $stmt = $pdo->prepare("SELECT id, user_id, status, items, points_redeemed, points_earned FROM orders WHERE id = ? FOR UPDATE");
                $stmt->execute([$orderId]);
                $ord = $stmt->fetch(PDO::FETCH_ASSOC);
                if (!$ord || (string)$ord['user_id'] !== (string)$authUser['id']) {
                    throw new Exception("Order not found.");
                }
                if (strcasecmp(trim((string)$ord['status']), 'Processing') !== 0) {
                    throw new Exception("Only Processing orders can be cancelled.");
                }

                $oiStmt = $pdo->prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?");
                $oiStmt->execute([$orderId]);
                $restored = false;
                $incStmt = $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
                foreach ($oiStmt->fetchAll(PDO::FETCH_ASSOC) as $oi) {
                    $incStmt->execute([intval($oi['quantity']), intval($oi['product_id'])]);
                    $restored = true;
                }
                if (!$restored && !empty($ord['items'])) {
                    $decoded = is_string($ord['items']) ? json_decode($ord['items'], true) : $ord['items'];
                    if (is_array($decoded)) {
                        foreach ($decoded as $it) {
                            $pid = intval($it['id'] ?? 0);
                            $qty = intval($it['quantity'] ?? 0);
                            if ($pid > 0 && $qty > 0) $incStmt->execute([$qty, $pid]);
                        }
                    }
                }

                $pRedeemed = intval($ord['points_redeemed'] ?? 0);
                $pEarned = intval($ord['points_earned'] ?? 0);
                $netDelta = $pRedeemed - $pEarned;
                if ($netDelta !== 0) {
                    $pdo->prepare("UPDATE users SET loyalty_points = GREATEST(0, loyalty_points + ?) WHERE id = ?")->execute([$netDelta, $authUser['id']]);
                    $pdo->prepare("INSERT INTO loyalty_transactions (user_id, order_id, points_change, description) VALUES (?, ?, ?, ?)")
                        ->execute([$authUser['id'], $orderId, $netDelta, "Order #$orderId cancelled (points adjusted)"]);
                }

                $pdo->prepare("UPDATE orders SET status = 'Cancelled' WHERE id = ?")->execute([$orderId]);
                $pdo->commit();
                echo json_encode(["success" => true, "status" => "Cancelled"]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'getInquiryMessages':
            $authUser = requireCustomer($pdo, $input);
            autoCloseStaleInquiries($pdo);
            $inqId = intval($input['inquiry_id'] ?? 0);
            $stmt = $pdo->prepare("SELECT * FROM inquiries WHERE id = ?");
            $stmt->execute([$inqId]);
            $inq = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$inq || ((string)($inq['user_id'] ?? '') !== (string)$authUser['id'] && strtolower($inq['email'] ?? '') !== strtolower($authUser['email'] ?? ''))) {
                echo json_encode(["success" => false, "error" => "Chat not found."]);
                break;
            }
            $mStmt = $pdo->prepare("SELECT * FROM inquiry_messages WHERE inquiry_id = ? ORDER BY id ASC");
            $mStmt->execute([$inqId]);
            echo json_encode(["success" => true, "inquiry" => $inq, "messages" => $mStmt->fetchAll(PDO::FETCH_ASSOC)]);
            break;

        case 'sendInquiryReply':
            $authUser = requireCustomer($pdo, $input);
            autoCloseStaleInquiries($pdo);
            $inqId = intval($input['inquiry_id'] ?? 0);
            $msg = trim($input['message'] ?? '');
            if ($inqId <= 0 || $msg === '') {
                echo json_encode(["success" => false, "error" => "Message cannot be empty."]);
                break;
            }
            $stmt = $pdo->prepare("SELECT * FROM inquiries WHERE id = ?");
            $stmt->execute([$inqId]);
            $inq = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$inq || ((string)($inq['user_id'] ?? '') !== (string)$authUser['id'] && strtolower($inq['email'] ?? '') !== strtolower($authUser['email'] ?? ''))) {
                echo json_encode(["success" => false, "error" => "Chat not found."]);
                break;
            }
            if ($inq['status'] === 'Ended') {
                echo json_encode(["success" => false, "error" => "This chat has already ended."]);
                break;
            }
            $senderName = trim(($authUser['firstName'] ?? '') . ' ' . ($authUser['lastName'] ?? '')) ?: $inq['name'];
            $pdo->prepare("INSERT INTO inquiry_messages (inquiry_id, sender_type, sender_name, message) VALUES (?, 'customer', ?, ?)")
                ->execute([$inqId, $senderName, $msg]);
            $pdo->prepare("UPDATE inquiries SET last_customer_reply_at = NOW() WHERE id = ?")->execute([$inqId]);
            echo json_encode(["success" => true]);
            break;

        case 'endInquiryChat':
            $authUser = requireCustomer($pdo, $input);
            $inqId = intval($input['inquiry_id'] ?? 0);
            $stmt = $pdo->prepare("SELECT * FROM inquiries WHERE id = ?");
            $stmt->execute([$inqId]);
            $inq = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$inq || ((string)($inq['user_id'] ?? '') !== (string)$authUser['id'] && strtolower($inq['email'] ?? '') !== strtolower($authUser['email'] ?? ''))) {
                echo json_encode(["success" => false, "error" => "Chat not found."]);
                break;
            }
            $pdo->prepare("UPDATE inquiries SET status = 'Ended' WHERE id = ?")->execute([$inqId]);
            echo json_encode(["success" => true, "status" => "Ended"]);
            break;

        default:
            echo json_encode(["success" => false, "error" => "Invalid action for Customer API."]);
            break;
    }
} catch (Exception $e) {
    echo json_encode(["success" => false, "error" => "Database Query Error: " . $e->getMessage()]);
}
