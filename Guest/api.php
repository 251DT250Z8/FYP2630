<?php
define('PETTOY_SUB_API', true);
require_once __DIR__ . '/../api.php';

try {
    if (handleSharedApiAction($pdo, $action, $input)) {
        exit();
    }

    switch ($action) {
        // Authenticate user across admsta (Admin/Staff) or users (Customer) and issue HMAC token
        case 'login':
            $email = strtolower(trim($input['email'] ?? ''));
            $password = $input['password'] ?? '';

            $user = findAccountByEmail($pdo, $email);

            if (!$user) {
                echo json_encode(["success" => false, "error" => "Invalid email or password"]);
                break;
            }

            $accountTable = ($user['account_type'] ?? 'users') === 'admsta' ? 'admsta' : 'users';
            $storedPass = $user['password'];
            $isValid = false;

            // Verify hashed password; auto-upgrade legacy plaintext passwords on first login
            if (password_verify($password, $storedPass)) {
                $isValid = true;
            } elseif ($storedPass === $password) {
                $isValid = true;
                $newHash = password_hash($password, PASSWORD_DEFAULT);
                $up = $pdo->prepare("UPDATE $accountTable SET password = ? WHERE id = ?");
                $up->execute([$newHash, $user['id']]);
                $storedPass = $newHash;
            }

            if ($isValid) {
                // Save PHP session and return signed token for file:// or API requests
                $_SESSION['user_id'] = $user['id'];
                $_SESSION['account_type'] = $accountTable;
                $_SESSION['role'] = strtolower($user['role'] ?? ($accountTable === 'admsta' ? 'staff' : 'customer'));
                $_SESSION['email'] = $user['email'];
                $authToken = issueAuthToken($user['id'], $storedPass, $accountTable);
                unset($user['password']);
                $user['role'] = $_SESSION['role'];
                $user['account_type'] = $accountTable;
                echo json_encode(["success" => true, "user" => $user, "token" => $authToken]);
            } else {
                echo json_encode(["success" => false, "error" => "Invalid email or password"]);
            }
            break;

        // Create a new customer account in `users` (locked to +60 and Malaysia)
        case 'register':
            $u = $input['user'] ?? [];
            $email = strtolower(trim($u['email'] ?? ''));
            $rawPass = $u['password'] ?? '';
            $firstName = trim($u['firstName'] ?? '');
            $lastName = trim($u['lastName'] ?? '');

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

            if (findAccountByEmail($pdo, $email)) {
                echo json_encode(["success" => false, "error" => "Email already registered!"]);
                break;
            }

            $hashedPassword = password_hash($rawPass, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare("INSERT INTO users (email, password, role, firstName, lastName, phoneExt, country) VALUES (?, ?, 'customer', ?, ?, '+60', 'Malaysia')");
            $stmt->execute([$email, $hashedPassword, $firstName, $lastName]);
            echo json_encode(["success" => true]);
            break;

        case 'submitContact':
            handleContactSubmissionShared($pdo, $input);
            break;

        default:
            echo json_encode(["success" => false, "error" => "Invalid action for Guest API."]);
            break;
    }
} catch (Exception $e) {
    echo json_encode(["success" => false, "error" => "Database Query Error: " . $e->getMessage()]);
}
