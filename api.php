<?php
/**
 * ============================================================================
 * PETTOY STORE - SHARED BACKEND CORE (api.php)
 * ============================================================================
 * EDITING NOTES:
 * 1. Database settings ($host, $username, $password, dbname=fyp_ai) are below.
 * 2. Accounts are split into two tables:
 *    - `admsta`: Admin & Staff accounts
 *    - `users` : Customer accounts (includes `loyalty_points`)
 * 3. Auth uses PHP sessions + HMAC-SHA256 tokens (`id.account_type.sig`).
 * 4. Shared actions (`getAll`, `checkAuth`, `logout`, `submitContact`) live in
 *    handleSharedApiAction(); module-specific actions live in:
 *    - Guest/api.php     (login, register)
 *    - Customer/api.php  (cart, addOrder + loyalty, cancelOrder, confirmDelivery, chat)
 *    - Admin/api.php     (products, categories, orders, admsta/users, chat reply)
 * ============================================================================
 */
ini_set('display_errors', 0);
error_reporting(E_ALL);

if (session_status() === PHP_SESSION_NONE) {
    session_start([
        'cookie_httponly' => true,
        'cookie_samesite' => 'Lax'
    ]);
}

$reqOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($reqOrigin !== '' && (preg_match('#^https?://(localhost|127\.0\.0\.1)(:\d+)?$#i', $reqOrigin) || $reqOrigin === 'null')) {
    header("Access-Control-Allow-Origin: " . $reqOrigin);
    header("Access-Control-Allow-Credentials: true");
    header("Vary: Origin");
} else {
    header("Access-Control-Allow-Origin: *");
}
header("Access-Control-Allow-Methods: POST, GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");
header("Content-Type: application/json; charset=UTF-8");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

$host = 'localhost';
$username = 'root';
$password = '';

try {
    $pdo = new PDO("mysql:host=$host;dbname=pettoystore;charset=utf8mb4", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    echo json_encode(["success" => false, "error" => "Connection failed: " . $e->getMessage()]);
    exit();
}

$rawInput = file_get_contents("php://input");
$input = json_decode($rawInput, true);
if (!is_array($input)) {
    $input = [];
}

$action = isset($input['action']) ? $input['action'] : (isset($_GET['action']) ? $_GET['action'] : '');

define('PETTOY_AUTH_SECRET', getenv('PETTOY_AUTH_SECRET') ?: 'PetToyStore_MY_2026_#HMAC_Key_!9f8e7d6c');

function issueAuthToken($userId, $passwordHash, $accountType = 'users') {
    $type = ($accountType === 'admsta') ? 'admsta' : 'users';
    $sig = hash_hmac('sha256', (string)$userId . '|' . $type . '|' . substr((string)$passwordHash, 0, 16), PETTOY_AUTH_SECRET);
    return (string)$userId . '.' . $type . '.' . $sig;
}

function fetchAccountByTableAndId($pdo, $table, $id) {
    $tbl = ($table === 'admsta') ? 'admsta' : 'users';
    $cols = ($tbl === 'users')
        ? "id, email, password, role, firstName, lastName, loyalty_points"
        : "id, email, password, role, firstName, lastName";
    $stmt = $pdo->prepare("SELECT $cols FROM $tbl WHERE id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) return null;
    $row['role'] = strtolower($row['role'] ?? ($tbl === 'admsta' ? 'staff' : 'customer'));
    $row['account_type'] = $tbl;
    return $row;
}

function findAccountByEmail($pdo, $email) {
    $stmtAdm = $pdo->prepare("SELECT id, email, password, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country FROM admsta WHERE LOWER(email) = ?");
    $stmtAdm->execute([$email]);
    $adm = $stmtAdm->fetch(PDO::FETCH_ASSOC);
    if ($adm) {
        $adm['role'] = strtolower($adm['role'] ?? 'staff');
        $adm['account_type'] = 'admsta';
        return $adm;
    }

    $stmtUsr = $pdo->prepare("SELECT id, email, password, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country FROM users WHERE LOWER(email) = ?");
    $stmtUsr->execute([$email]);
    $usr = $stmtUsr->fetch(PDO::FETCH_ASSOC);
    if ($usr) {
        $usr['role'] = 'customer';
        $usr['account_type'] = 'users';
        return $usr;
    }
    return null;
}

// Automatically close support chats to 'Ended' if customer has not replied within 30 minutes of last staff reply
function autoCloseStaleInquiries($pdo) {
    try {
        $pdo->exec("UPDATE inquiries
                    SET status = 'Ended'
                    WHERE status = 'Replying'
                      AND last_staff_reply_at IS NOT NULL
                      AND TIMESTAMPDIFF(MINUTE, last_staff_reply_at, NOW()) >= 30
                      AND (last_customer_reply_at IS NULL OR last_customer_reply_at < last_staff_reply_at)");
    } catch (Exception $e) {}
}

// Format Malaysian phone numbers to max 10 digits with 2-4-4 spacing (e.g. "12 3456 7890")
function formatMyPhoneServer($raw) {
    $digits = preg_replace('/\D/', '', (string)$raw);
    $digits = substr($digits, 0, 10);
    if ($digits === '') return '';
    if (strlen($digits) <= 2) return $digits;
    if (strlen($digits) <= 6) return substr($digits, 0, 2) . ' ' . substr($digits, 2);
    return substr($digits, 0, 2) . ' ' . substr($digits, 2, 4) . ' ' . substr($digits, 6);
}

// Resolve logged-in account from PHP session cookie or signed HMAC auth_token
function getAuthenticatedUser($pdo, $input = []) {
    $sessionUid = $_SESSION['user_id'] ?? null;
    if ($sessionUid) {
        $sessionType = (($_SESSION['account_type'] ?? 'users') === 'admsta') ? 'admsta' : 'users';
        $user = fetchAccountByTableAndId($pdo, $sessionType, $sessionUid);
        if ($user) {
            $user['token'] = issueAuthToken($user['id'], $user['password'], $sessionType);
            unset($user['password']);
            return $user;
        }
        return null;
    }

    // Fallback for file:// cross-origin requests where cookies cannot be sent:
    // require a cryptographically verified HMAC token rather than trusting raw user_id.
    $token = trim((string)($input['auth_token'] ?? ''));
    if ($token !== '' && strpos($token, '.') !== false) {
        $parts = explode('.', $token);
        if (count($parts) === 3 && ctype_digit($parts[0]) && in_array($parts[1], ['admsta', 'users'], true) && $parts[2] !== '') {
            $user = fetchAccountByTableAndId($pdo, $parts[1], $parts[0]);
            if ($user && hash_equals(issueAuthToken($user['id'], $user['password'], $parts[1]), $token)) {
                $user['token'] = $token;
                unset($user['password']);
                return $user;
            }
        }
    }

    return null;
}

function requireAuth($pdo, $input = []) {
    $user = getAuthenticatedUser($pdo, $input);
    if (!$user) {
        echo json_encode(["success" => false, "error" => "Authentication required."]);
        exit();
    }
    return $user;
}

function requireStaffOrAdmin($pdo, $input = []) {
    $user = requireAuth($pdo, $input);
    $role = strtolower($user['role'] ?? '');
    if ($role !== 'admin' && $role !== 'staff') {
        echo json_encode(["success" => false, "error" => "Access denied. Staff or Admin privileges required."]);
        exit();
    }
    return $user;
}

function requireAdmin($pdo, $input = []) {
    $user = requireAuth($pdo, $input);
    if (strtolower($user['role'] ?? '') !== 'admin') {
        echo json_encode(["success" => false, "error" => "Access denied. Admin privileges required."]);
        exit();
    }
    return $user;
}

function handleContactSubmissionShared($pdo, $input) {
    $authUser = getAuthenticatedUser($pdo, $input);
    $c = is_array($input['inquiry'] ?? null) ? $input['inquiry'] : (is_array($input['contact'] ?? null) ? $input['contact'] : $input);
    $name = trim($c['name'] ?? '');
    $email = strtolower(trim($c['email'] ?? ''));
    $message = trim($c['message'] ?? '');

    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $message === '') {
        echo json_encode(["success" => false, "error" => "Please provide your name, a valid email address, and your message."]);
        return;
    }

    $userId = ($authUser && ($authUser['account_type'] ?? 'users') === 'users') ? $authUser['id'] : null;
    $stmt = $pdo->prepare("INSERT INTO inquiries (user_id, name, email, message, status) VALUES (?, ?, ?, ?, 'Unsolved')");
    $stmt->execute([$userId, $name, $email, $message]);
    $inqId = $pdo->lastInsertId();

    try {
        $pdo->prepare("INSERT INTO inquiry_messages (inquiry_id, sender_type, sender_name, message) VALUES (?, 'customer', ?, ?)")
            ->execute([$inqId, $name, $message]);
    } catch (Exception $e) {}

    echo json_encode(["success" => true, "id" => $inqId]);
}

function handleProfileUpdateShared($pdo, $input) {
    $authUser = requireAuth($pdo, $input);
    $u = $input['user'] ?? [];
    $authTable = ($authUser['account_type'] ?? 'users') === 'admsta' ? 'admsta' : 'users';
    $targetTable = (isset($u['account_type']) && $u['account_type'] === 'admsta') ? 'admsta' : $authTable;
    $targetId = $u['id'] ?? $authUser['id'];

    if (((string)$targetId !== (string)$authUser['id'] || $targetTable !== $authTable) && $authUser['role'] !== 'admin') {
        echo json_encode(["success" => false, "error" => "Access denied."]);
        return;
    }

    if (trim((string)($u['firstName'] ?? '')) === '') {
        echo json_encode(["success" => false, "error" => "First Name is required."]);
        return;
    }

    $stmt = $pdo->prepare("SELECT id, password FROM $targetTable WHERE id=?");
    $stmt->execute([$targetId]);
    $dbUser = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$dbUser) {
        echo json_encode(["success" => false, "error" => "User account not found."]);
        return;
    }

    $colCheck = $pdo->query("SHOW COLUMNS FROM $targetTable LIKE 'add1'");
    $addressCol = $colCheck->rowCount() > 0 ? 'add1' : 'addr1';
    $formattedPhone = formatMyPhoneServer($u['phone'] ?? '');
    $lockedPhoneExt = '+60';
    $lockedCountry = 'Malaysia';

    $newHashForToken = $dbUser['password'];
    if (!empty($u['password']) && !empty($u['currentPassword'])) {
        if (strlen((string)$u['password']) < 6) {
            echo json_encode(["success" => false, "error" => "New password must be at least 6 characters."]);
            return;
        }
        $curPass = $u['currentPassword'];
        $stored = $dbUser['password'];
        $matches = password_verify($curPass, $stored) || ($stored === $curPass);

        if (!$matches) {
            echo json_encode(["success" => false, "error" => "Your Current Password is incorrect."]);
            return;
        }

        $newHash = password_hash($u['password'], PASSWORD_DEFAULT);
        $newHashForToken = $newHash;
        $stmt = $pdo->prepare("UPDATE $targetTable SET firstName=?, lastName=?, phoneExt=?, phone=?, $addressCol=?, city=?, state=?, zip=?, country=?, password=? WHERE id=?");
        $stmt->execute([
            trim((string)($u['firstName'] ?? '')),
            trim((string)($u['lastName'] ?? '')),
            $lockedPhoneExt,
            $formattedPhone,
            trim((string)($u['addr1'] ?? '')),
            trim((string)($u['city'] ?? '')),
            trim((string)($u['state'] ?? '')),
            trim((string)($u['zip'] ?? '')),
            $lockedCountry,
            $newHash,
            $targetId
        ]);
    } else {
        $stmt = $pdo->prepare("UPDATE $targetTable SET firstName=?, lastName=?, phoneExt=?, phone=?, $addressCol=?, city=?, state=?, zip=?, country=? WHERE id=?");
        $stmt->execute([
            trim((string)($u['firstName'] ?? '')),
            trim((string)($u['lastName'] ?? '')),
            $lockedPhoneExt,
            $formattedPhone,
            trim((string)($u['addr1'] ?? '')),
            trim((string)($u['city'] ?? '')),
            trim((string)($u['state'] ?? '')),
            trim((string)($u['zip'] ?? '')),
            $lockedCountry,
            $targetId
        ]);
    }

    $resp = ["success" => true];
    if ((string)$targetId === (string)$authUser['id'] && $targetTable === $authTable) {
        $resp["token"] = issueAuthToken($targetId, $newHashForToken, $targetTable);
    }
    echo json_encode($resp);
}

function handleSharedApiAction($pdo, $action, $input) {
    switch ($action) {
        case 'getAll':
            autoCloseStaleInquiries($pdo);
            $authUser = getAuthenticatedUser($pdo, $input);
            $authRole = strtolower($authUser['role'] ?? '');
            $authTable = ($authUser['account_type'] ?? 'users') === 'admsta' ? 'admsta' : 'users';
            $isPrivStaffOrAdmin = ($authRole === 'admin' || $authRole === 'staff');

            $users = [];
            $admsta = [];
            if ($isPrivStaffOrAdmin) {
                $usersRaw = $pdo->query("SELECT id, email, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country, loyalty_points FROM users ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC);
                foreach ($usersRaw as $u) {
                    $u['role'] = 'customer';
                    $u['account_type'] = 'users';
                    $u['addr1'] = $u['add1'] ?? '';
                    $users[] = $u;
                }
                $admRaw = $pdo->query("SELECT id, email, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country FROM admsta ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC);
                foreach ($admRaw as $a) {
                    $a['role'] = strtolower($a['role'] ?? 'staff');
                    $a['account_type'] = 'admsta';
                    $a['addr1'] = $a['add1'] ?? '';
                    $admsta[] = $a;
                }
            } elseif ($authUser) {
                $cols = ($authTable === 'users')
                    ? "id, email, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country, loyalty_points"
                    : "id, email, role, firstName, lastName, phoneExt, phone, add1, city, state, zip, country";
                $uStmt = $pdo->prepare("SELECT $cols FROM $authTable WHERE id = ?");
                $uStmt->execute([$authUser['id']]);
                foreach ($uStmt->fetchAll(PDO::FETCH_ASSOC) as $u) {
                    $u['account_type'] = $authTable;
                    $u['addr1'] = $u['add1'] ?? '';
                    if ($authTable === 'admsta') $admsta[] = $u;
                    else $users[] = $u;
                }
            }

            $categories = $pdo->query("SELECT * FROM categories")->fetchAll(PDO::FETCH_ASSOC);
            $products = $pdo->query("SELECT * FROM products")->fetchAll(PDO::FETCH_ASSOC);

            $ordersRaw = [];
            if ($isPrivStaffOrAdmin) {
                $ordersRaw = $pdo->query("SELECT * FROM orders ORDER BY id DESC")->fetchAll(PDO::FETCH_ASSOC);
            } elseif ($authUser && $authTable === 'users') {
                $oStmt = $pdo->prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC");
                $oStmt->execute([$authUser['id']]);
                $ordersRaw = $oStmt->fetchAll(PDO::FETCH_ASSOC);
            }
            $orders = [];
            foreach ($ordersRaw as $o) {
                $items = is_string($o['items']) ? json_decode($o['items'], true) : $o['items'];
                if (empty($items)) {
                    $oiStmt = $pdo->prepare("SELECT oi.product_id AS id, p.name, oi.unit_price AS price, oi.quantity
                                             FROM order_items oi
                                             LEFT JOIN products p ON oi.product_id = p.id
                                             WHERE oi.order_id = ?");
                    $oiStmt->execute([$o['id']]);
                    $items = $oiStmt->fetchAll(PDO::FETCH_ASSOC);
                }
                $o['items'] = is_array($items) ? $items : [];
                $orders[] = $o;
            }

            $comments = $pdo->query("SELECT c.*, u.firstName, u.lastName
                                     FROM comments c
                                     LEFT JOIN users u ON c.user_id = u.id
                                     ORDER BY c.date DESC")->fetchAll(PDO::FETCH_ASSOC);

            $inquiries = [];
            $inquiryMessages = [];
            if ($isPrivStaffOrAdmin) {
                try {
                    $inquiries = $pdo->query("SELECT * FROM inquiries ORDER BY id DESC")->fetchAll(PDO::FETCH_ASSOC);
                    $inquiryMessages = $pdo->query("SELECT * FROM inquiry_messages ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC);
                } catch (Exception $e) {
                    $inquiries = [];
                    $inquiryMessages = [];
                }
            } elseif ($authUser && $authTable === 'users') {
                try {
                    $iqStmt = $pdo->prepare("SELECT * FROM inquiries WHERE user_id = ? OR LOWER(email) = ? ORDER BY id DESC");
                    $iqStmt->execute([$authUser['id'], strtolower($authUser['email'] ?? '')]);
                    $inquiries = $iqStmt->fetchAll(PDO::FETCH_ASSOC);
                    if (!empty($inquiries)) {
                        $ids = array_map(fn($x) => intval($x['id']), $inquiries);
                        $placeholders = implode(',', array_fill(0, count($ids), '?'));
                        $mStmt = $pdo->prepare("SELECT * FROM inquiry_messages WHERE inquiry_id IN ($placeholders) ORDER BY id ASC");
                        $mStmt->execute($ids);
                        $inquiryMessages = $mStmt->fetchAll(PDO::FETCH_ASSOC);
                    }
                } catch (Exception $e) {
                    $inquiries = [];
                    $inquiryMessages = [];
                }
            }

            $loyaltyTransactions = [];
            if ($isPrivStaffOrAdmin) {
                try {
                    $loyaltyTransactions = $pdo->query("SELECT * FROM loyalty_transactions ORDER BY id DESC LIMIT 100")->fetchAll(PDO::FETCH_ASSOC);
                } catch (Exception $e) {
                    $loyaltyTransactions = [];
                }
            } elseif ($authUser && $authTable === 'users') {
                try {
                    $ltStmt = $pdo->prepare("SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50");
                    $ltStmt->execute([$authUser['id']]);
                    $loyaltyTransactions = $ltStmt->fetchAll(PDO::FETCH_ASSOC);
                } catch (Exception $e) {
                    $loyaltyTransactions = [];
                }
            }

            echo json_encode([
                "users" => $users,
                "admsta" => $admsta,
                "categories" => $categories,
                "products" => $products,
                "orders" => $orders,
                "comments" => $comments,
                "inquiries" => $inquiries,
                "inquiry_messages" => $inquiryMessages,
                "loyalty_transactions" => $loyaltyTransactions
            ]);
            return true;

        case 'checkAuth':
            $user = getAuthenticatedUser($pdo, $input);
            if ($user) {
                echo json_encode(["success" => true, "authenticated" => true, "user" => $user, "token" => $user['token'] ?? '']);
            } else {
                echo json_encode(["success" => true, "authenticated" => false]);
            }
            return true;

        case 'logout':
            $_SESSION = [];
            if (session_id() !== '') {
                session_destroy();
            }
            echo json_encode(["success" => true]);
            return true;

        default:
            return false;
    }
}

if (!defined('PETTOY_SUB_API')) {
    try {
        if (!handleSharedApiAction($pdo, $action, $input)) {
            echo json_encode(["success" => false, "error" => "Invalid action."]);
        }
    } catch (Exception $e) {
        echo json_encode(["success" => false, "error" => "Database Query Error: " . $e->getMessage()]);
    }
}
