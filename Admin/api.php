<?php
define('PETTOY_SUB_API', true);
require_once __DIR__ . '/../api.php';

function getOrderQtyByProduct($pdo, $orderId, $rawItemsJson) {
    $qtyByProd = [];
    $oiStmt = $pdo->prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?");
    $oiStmt->execute([$orderId]);
    $rows = $oiStmt->fetchAll(PDO::FETCH_ASSOC);

    if (empty($rows)) {
        $decoded = is_string($rawItemsJson) ? json_decode($rawItemsJson, true) : $rawItemsJson;
        if (is_array($decoded)) {
            foreach ($decoded as $it) {
                $rows[] = ['product_id' => $it['id'] ?? ($it['product_id'] ?? 0), 'quantity' => $it['quantity'] ?? 0];
            }
        }
    }

    foreach ($rows as $r) {
        $pid = intval($r['product_id'] ?? 0);
        $qty = intval($r['quantity'] ?? 0);
        if ($pid > 0 && $qty > 0) {
            $qtyByProd[$pid] = ($qtyByProd[$pid] ?? 0) + $qty;
        }
    }
    ksort($qtyByProd);
    return $qtyByProd;
}

function applyOrderStockDelta($pdo, $qtyByProd, $direction) {
    if (empty($qtyByProd)) {
        return;
    }
    if ($direction < 0) {
        $lockProd = $pdo->prepare("SELECT id, name, stock FROM products WHERE id = ? FOR UPDATE");
        $decProd = $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?");
        foreach ($qtyByProd as $pid => $qty) {
            $lockProd->execute([$pid]);
            $prod = $lockProd->fetch(PDO::FETCH_ASSOC);
            if (!$prod || intval($prod['stock']) < $qty) {
                $avail = $prod ? intval($prod['stock']) : 0;
                $label = $prod ? $prod['name'] : "Product #$pid";
                throw new Exception("Insufficient stock to reactivate order for \"$label\" (need $qty, available $avail).");
            }
            $decProd->execute([$qty, $pid]);
        }
    } else {
        $incProd = $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
        foreach ($qtyByProd as $pid => $qty) {
            $incProd->execute([$qty, $pid]);
        }
    }
}

try {
    if (handleSharedApiAction($pdo, $action, $input)) {
        exit();
    }

    switch ($action) {
        case 'updateProfile':
            handleProfileUpdateShared($pdo, $input);
            break;

        case 'addAdminStaff':
            requireAdmin($pdo, $input);
            $u = $input['account'] ?? ($input['user'] ?? []);
            $firstName = trim($u['firstName'] ?? '');
            $lastName = trim($u['lastName'] ?? '');
            $email = strtolower(trim($u['email'] ?? ''));
            $rawPass = (string)($u['password'] ?? '');
            $role = strtolower(trim($u['role'] ?? 'staff'));
            if ($firstName === '') {
                echo json_encode(["success" => false, "error" => "First Name is required."]);
                break;
            }
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                echo json_encode(["success" => false, "error" => "Please provide a valid email address."]);
                break;
            }
            if (strlen($rawPass) < 6) {
                echo json_encode(["success" => false, "error" => "Password must be at least 6 characters."]);
                break;
            }
            if (!in_array($role, ['admin', 'staff'], true)) {
                echo json_encode(["success" => false, "error" => "Role must be Admin or Staff."]);
                break;
            }
            if (findAccountByEmail($pdo, $email)) {
                echo json_encode(["success" => false, "error" => "Email already registered!"]);
                break;
            }
            $hashedPassword = password_hash($rawPass, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare("INSERT INTO admsta (email, password, role, firstName, lastName, phoneExt, country) VALUES (?, ?, ?, ?, ?, '+60', 'Malaysia')");
            $stmt->execute([$email, $hashedPassword, $role, $firstName, $lastName]);
            echo json_encode(["success" => true, "id" => $pdo->lastInsertId()]);
            break;

        case 'updateUserRole':
            $authAdmin = requireAdmin($pdo, $input);
            $targetId = $input['id'] ?? null;
            $sourceTable = (isset($input['account_type']) && $input['account_type'] === 'admsta') ? 'admsta' : 'users';
            // If account_type wasn't sent explicitly, detect safely when role stays in admsta vs users
            if (!isset($input['account_type'])) {
                $chkAdm = $pdo->prepare("SELECT id FROM admsta WHERE id = ?");
                $chkAdm->execute([$targetId]);
                $chkUsr = $pdo->prepare("SELECT id FROM users WHERE id = ?");
                $chkUsr->execute([$targetId]);
                if ($chkAdm->rowCount() > 0 && $chkUsr->rowCount() === 0) $sourceTable = 'admsta';
            }
            $roleName = strtolower(trim($input['role'] ?? ''));
            if (!in_array($roleName, ['admin', 'staff', 'customer'], true)) {
                echo json_encode(["success" => false, "error" => "Invalid role specified."]);
                break;
            }
            $authTable = ($authAdmin['account_type'] ?? 'admsta');
            if ($sourceTable === $authTable && (string)$targetId === (string)$authAdmin['id'] && $roleName !== 'admin') {
                echo json_encode(["success" => false, "error" => "Cannot change your own logged-in admin role."]);
                break;
            }

            $chk = $pdo->prepare("SELECT * FROM $sourceTable WHERE id = ?");
            $chk->execute([$targetId]);
            $row = $chk->fetch(PDO::FETCH_ASSOC);
            if (!$row) {
                echo json_encode(["success" => false, "error" => "Account not found."]);
                break;
            }
            $curRole = strtolower($row['role'] ?? ($sourceTable === 'admsta' ? 'staff' : 'customer'));
            if ($sourceTable === 'admsta' && $curRole === 'admin' && $roleName !== 'admin') {
                $admCount = (int)$pdo->query("SELECT COUNT(*) FROM admsta WHERE LOWER(role) = 'admin'")->fetchColumn();
                if ($admCount <= 1) {
                    echo json_encode(["success" => false, "error" => "Cannot demote the last admin account."]);
                    break;
                }
            }

            $destTable = ($roleName === 'customer') ? 'users' : 'admsta';
            if ($sourceTable === $destTable) {
                $pdo->prepare("UPDATE $sourceTable SET role = ? WHERE id = ?")->execute([$roleName, $targetId]);
                echo json_encode(["success" => true]);
            } else {
                $pdo->beginTransaction();
                try {
                    if ($destTable === 'admsta') {
                        $ins = $pdo->prepare("INSERT INTO admsta (email, password, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                        $ins->execute([
                            $row['email'], $row['password'], $roleName, $row['firstName'] ?? '', $row['lastName'] ?? '',
                            $row['phoneExt'] ?: '+60', $row['phone'] ?? null, $row['add1'] ?? null,
                            $row['city'] ?? '', $row['state'] ?? '', $row['zip'] ?? '', $row['country'] ?: 'Malaysia'
                        ]);
                        $pdo->prepare("UPDATE orders SET user_id = NULL WHERE user_id = ?")->execute([$targetId]);
                        $pdo->prepare("UPDATE comments SET user_id = NULL WHERE user_id = ?")->execute([$targetId]);
                        $pdo->prepare("UPDATE inquiries SET user_id = NULL WHERE user_id = ?")->execute([$targetId]);
                        $pdo->prepare("DELETE FROM users WHERE id = ?")->execute([$targetId]);
                    } else {
                        $ins = $pdo->prepare("INSERT INTO users (email, password, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country) VALUES (?, ?, 'customer', ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                        $ins->execute([
                            $row['email'], $row['password'], $row['firstName'] ?? '', $row['lastName'] ?? '',
                            $row['phoneExt'] ?: '+60', $row['phone'] ?? null, $row['add1'] ?? null,
                            $row['city'] ?? '', $row['state'] ?? '', $row['zip'] ?? '', $row['country'] ?: 'Malaysia'
                        ]);
                        $pdo->prepare("DELETE FROM admsta WHERE id = ?")->execute([$targetId]);
                    }
                    $pdo->commit();
                    echo json_encode(["success" => true]);
                } catch (Exception $txEx) {
                    if ($pdo->inTransaction()) $pdo->rollBack();
                    echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
                }
            }
            break;

        case 'deleteUser':
            $authAdmin = requireAdmin($pdo, $input);
            $targetId = $input['id'] ?? null;
            $targetTable = (isset($input['account_type']) && $input['account_type'] === 'admsta') ? 'admsta' : 'users';
            $authTable = ($authAdmin['account_type'] ?? 'admsta');
            if ($targetTable === $authTable && (string)$targetId === (string)$authAdmin['id']) {
                echo json_encode(["success" => false, "error" => "Cannot delete your own logged-in admin account."]);
                break;
            }
            if ($targetTable === 'admsta') {
                $chk = $pdo->prepare("SELECT role FROM admsta WHERE id = ?");
                $chk->execute([$targetId]);
                $curRole = strtolower($chk->fetchColumn() ?: '');
                if ($curRole === 'admin') {
                    $admCount = (int)$pdo->query("SELECT COUNT(*) FROM admsta WHERE LOWER(role) = 'admin'")->fetchColumn();
                    if ($admCount <= 1) {
                        echo json_encode(["success" => false, "error" => "Cannot delete the last admin account."]);
                        break;
                    }
                }
                $pdo->prepare("DELETE FROM admsta WHERE id = ?")->execute([$targetId]);
                echo json_encode(["success" => true]);
                break;
            }
            $pdo->beginTransaction();
            try {
                $pdo->prepare("UPDATE orders SET user_id = NULL WHERE user_id = ?")->execute([$targetId]);
                $pdo->prepare("UPDATE comments SET user_id = NULL WHERE user_id = ?")->execute([$targetId]);
                $pdo->prepare("UPDATE inquiries SET user_id = NULL WHERE user_id = ?")->execute([$targetId]);
                $pdo->prepare("DELETE FROM users WHERE id=?")->execute([$targetId]);
                $pdo->commit();
                echo json_encode(["success" => true]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'addCategory':
            requireStaffOrAdmin($pdo, $input);
            $catName = trim($input['name'] ?? '');
            if ($catName === '') {
                echo json_encode(["success" => false, "error" => "Category name is required."]);
                break;
            }
            $dup = $pdo->prepare("SELECT id FROM categories WHERE LOWER(name) = LOWER(?)");
            $dup->execute([$catName]);
            if ($dup->rowCount() > 0) {
                echo json_encode(["success" => false, "error" => "Category already exists."]);
                break;
            }
            $stmt = $pdo->prepare("INSERT INTO categories (name) VALUES (?)");
            $stmt->execute([$catName]);
            echo json_encode(["success" => true]);
            break;

        case 'deleteCategory':
            requireStaffOrAdmin($pdo, $input);
            $catId = $input['id'] ?? null;
            $pdo->beginTransaction();
            try {
                $pdo->prepare("UPDATE products SET category_id = NULL WHERE category_id = ?")->execute([$catId]);
                $pdo->prepare("DELETE FROM categories WHERE id=?")->execute([$catId]);
                $pdo->commit();
                echo json_encode(["success" => true]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'addProduct':
            requireStaffOrAdmin($pdo, $input);
            $p = $input['product'] ?? [];
            $name = trim($p['name'] ?? '');
            $price = isset($p['price']) ? floatval($p['price']) : -1;
            $stock = isset($p['stock']) ? intval($p['stock']) : -1;
            if ($name === '' || $price < 0 || $stock < 0) {
                echo json_encode(["success" => false, "error" => "Valid product name, non-negative price, and non-negative stock are required."]);
                break;
            }
            $img = isset($p['image']) ? trim($p['image']) : '';
            $catId = !empty($p['category_id']) ? $p['category_id'] : null;
            $stmt = $pdo->prepare("INSERT INTO products (name, price, stock, category_id, description, image) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([$name, $price, $stock, $catId, trim($p['desc'] ?? ''), $img]);
            echo json_encode(["success" => true, "id" => $pdo->lastInsertId()]);
            break;

        case 'updateProduct':
            requireStaffOrAdmin($pdo, $input);
            $p = $input['product'] ?? [];
            $name = trim($p['name'] ?? '');
            $price = isset($p['price']) ? floatval($p['price']) : -1;
            $stock = isset($p['stock']) ? intval($p['stock']) : -1;
            if ($name === '' || $price < 0 || $stock < 0 || empty($p['id'])) {
                echo json_encode(["success" => false, "error" => "Valid product details are required."]);
                break;
            }
            $image = isset($p['image']) ? trim($p['image']) : null;
            $catId = !empty($p['category_id']) ? $p['category_id'] : null;
            if ($image !== null) {
                $stmt = $pdo->prepare("UPDATE products SET name=?, price=?, stock=?, category_id=?, description=?, image=? WHERE id=?");
                $stmt->execute([$name, $price, $stock, $catId, trim($p['desc'] ?? ''), $image, $p['id']]);
            } else {
                $stmt = $pdo->prepare("UPDATE products SET name=?, price=?, stock=?, category_id=?, description=? WHERE id=?");
                $stmt->execute([$name, $price, $stock, $catId, trim($p['desc'] ?? ''), $p['id']]);
            }
            echo json_encode(["success" => true]);
            break;

        case 'deleteProduct':
            requireStaffOrAdmin($pdo, $input);
            $prodId = $input['id'] ?? null;
            $pdo->beginTransaction();
            try {
                $pdo->prepare("DELETE FROM comments WHERE product_id=?")->execute([$prodId]);
                $pdo->prepare("DELETE FROM products WHERE id=?")->execute([$prodId]);
                $pdo->commit();
                echo json_encode(["success" => true]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'updateOrderStatus':
            requireStaffOrAdmin($pdo, $input);
            $orderId = $input['id'] ?? null;
            $status = trim($input['status'] ?? 'Processing');
            $allowedStatuses = ['Processing', 'Shipped', 'Delivered', 'Cancelled'];
            if (!in_array($status, $allowedStatuses, true)) {
                echo json_encode(["success" => false, "error" => "Invalid order status."]);
                break;
            }
            $tracking = $input['tracking_number'] ?? null;
            $courier = $input['courier'] ?? null;

            $pdo->beginTransaction();
            try {
                $ordStmt = $pdo->prepare("SELECT id, status, items FROM orders WHERE id=? FOR UPDATE");
                $ordStmt->execute([$orderId]);
                $orderRow = $ordStmt->fetch(PDO::FETCH_ASSOC);
                if (!$orderRow) {
                    throw new Exception("Order not found.");
                }

                $wasCancelled = (strcasecmp(trim((string)$orderRow['status']), 'Cancelled') === 0);
                $nowCancelled = (strcasecmp($status, 'Cancelled') === 0);
                $stockAdjusted = false;

                if ($wasCancelled !== $nowCancelled) {
                    $qtyByProd = getOrderQtyByProduct($pdo, $orderId, $orderRow['items'] ?? '[]');
                    if (!$wasCancelled && $nowCancelled) {
                        applyOrderStockDelta($pdo, $qtyByProd, +1);
                        $stockAdjusted = true;
                    } elseif ($wasCancelled && !$nowCancelled) {
                        applyOrderStockDelta($pdo, $qtyByProd, -1);
                        $stockAdjusted = true;
                    }
                }

                if ($tracking !== null && $courier !== null) {
                    $stmt = $pdo->prepare("UPDATE orders SET status=?, tracking_number=?, courier=? WHERE id=?");
                    $stmt->execute([$status, trim($tracking), trim($courier), $orderId]);
                } elseif ($tracking !== null) {
                    $stmt = $pdo->prepare("UPDATE orders SET status=?, tracking_number=? WHERE id=?");
                    $stmt->execute([$status, trim($tracking), $orderId]);
                } else {
                    $stmt = $pdo->prepare("UPDATE orders SET status=? WHERE id=?");
                    $stmt->execute([$status, $orderId]);
                }

                $pdo->commit();
                echo json_encode(["success" => true, "stockAdjusted" => $stockAdjusted]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'deleteOrder':
            requireStaffOrAdmin($pdo, $input);
            $orderId = $input['id'] ?? null;
            $pdo->beginTransaction();
            try {
                $ordStmt = $pdo->prepare("SELECT id, status, items FROM orders WHERE id=? FOR UPDATE");
                $ordStmt->execute([$orderId]);
                $orderRow = $ordStmt->fetch(PDO::FETCH_ASSOC);
                if ($orderRow && strcasecmp(trim((string)$orderRow['status']), 'Cancelled') !== 0) {
                    $qtyByProd = getOrderQtyByProduct($pdo, $orderId, $orderRow['items'] ?? '[]');
                    applyOrderStockDelta($pdo, $qtyByProd, +1);
                }

                $pdo->prepare("DELETE FROM order_items WHERE order_id=?")->execute([$orderId]);
                $pdo->prepare("DELETE FROM orders WHERE id=?")->execute([$orderId]);
                $pdo->commit();
                echo json_encode(["success" => true]);
            } catch (Exception $txEx) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                echo json_encode(["success" => false, "error" => $txEx->getMessage()]);
            }
            break;

        case 'updateInquiryStatus':
            requireStaffOrAdmin($pdo, $input);
            $inqId = intval($input['id'] ?? 0);
            $inqStatus = trim($input['status'] ?? 'Unsolved');
            if ($inqId <= 0 || !in_array($inqStatus, ['Unsolved', 'Replying', 'Ended'], true)) {
                echo json_encode(["success" => false, "error" => "Invalid inquiry ID or status."]);
                break;
            }
            $pdo->prepare("UPDATE inquiries SET status=?, updated_at=NOW() WHERE id=?")->execute([$inqStatus, $inqId]);
            echo json_encode(["success" => true]);
            break;

        case 'getInquiryMessages':
            requireStaffOrAdmin($pdo, $input);
            autoCloseStaleInquiries($pdo);
            $inqId = intval($input['inquiry_id'] ?? ($_GET['inquiry_id'] ?? 0));
            if ($inqId <= 0) {
                echo json_encode(["success" => false, "error" => "Invalid inquiry ID."]);
                break;
            }
            $inqStmt = $pdo->prepare("SELECT * FROM inquiries WHERE id=?");
            $inqStmt->execute([$inqId]);
            $inq = $inqStmt->fetch();
            if (!$inq) {
                echo json_encode(["success" => false, "error" => "Inquiry not found."]);
                break;
            }
            $msgStmt = $pdo->prepare("SELECT * FROM inquiry_messages WHERE inquiry_id=? ORDER BY id ASC");
            $msgStmt->execute([$inqId]);
            echo json_encode(["success" => true, "inquiry" => $inq, "messages" => $msgStmt->fetchAll()]);
            break;

        case 'sendInquiryReply':
            $staff = requireStaffOrAdmin($pdo, $input);
            autoCloseStaleInquiries($pdo);
            $inqId = intval($input['inquiry_id'] ?? 0);
            $message = trim($input['message'] ?? '');
            if ($inqId <= 0 || $message === '') {
                echo json_encode(["success" => false, "error" => "Inquiry ID and message are required."]);
                break;
            }
            $inqStmt = $pdo->prepare("SELECT * FROM inquiries WHERE id=?");
            $inqStmt->execute([$inqId]);
            $inq = $inqStmt->fetch();
            if (!$inq) {
                echo json_encode(["success" => false, "error" => "Inquiry not found."]);
                break;
            }
            if ($inq['status'] === 'Ended') {
                echo json_encode(["success" => false, "error" => "This chat has already ended."]);
                break;
            }
            $senderName = $staff['name'] ?: 'Support Staff';
            $pdo->prepare("INSERT INTO inquiry_messages (inquiry_id, sender_type, sender_name, message) VALUES (?, 'staff', ?, ?)")
                ->execute([$inqId, $senderName, $message]);
            $pdo->prepare("UPDATE inquiries SET status='Replying', last_staff_reply_at=NOW(), updated_at=NOW() WHERE id=?")
                ->execute([$inqId]);
            echo json_encode(["success" => true]);
            break;

        case 'deleteInquiry':
            requireStaffOrAdmin($pdo, $input);
            $inqId = intval($input['id'] ?? 0);
            if ($inqId <= 0) {
                echo json_encode(["success" => false, "error" => "Invalid inquiry ID."]);
                break;
            }
            $pdo->prepare("DELETE FROM inquiries WHERE id=?")->execute([$inqId]);
            echo json_encode(["success" => true]);
            break;

        default:
            echo json_encode(["success" => false, "error" => "Invalid action for Admin API."]);
            break;
    }
} catch (Exception $e) {
    echo json_encode(["success" => false, "error" => "Database Query Error: " . $e->getMessage()]);
}
