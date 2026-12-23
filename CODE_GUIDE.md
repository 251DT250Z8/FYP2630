# PetToy Store (`fyp_ai`) — Quick Code & Editing Guide

This guide explains where everything lives so you can easily customize colors, database settings, loyalty rules, or pages.

---

## 1. Folder Structure

- **`api.php`** — Shared PHP backend core (MySQL PDO connection to `fyp_ai`, HMAC auth tokens, `getAll` data loader, shared profile/contact handlers).
- **`app.js`** — Shared frontend core (`apiCall`, `fetchStoreData`, session sync, phone `2-4-4` formatter, shared navbar/footer chrome).
- **`fyp_ai.sql`** — Full MySQL schema and seed data (`admsta`, `users`, `categories`, `products`, `orders`, `order_items`, `comments`, `inquiries`, `inquiry_messages`, `loyalty_transactions`).
- **`Guest/`** — Public storefront (`index.html`, `about.html`, `products.html`, `product-detail.html`, `contact.html`, `login.html`, `register.html`, `style.css`, `app.js`, `api.php`).
- **`Customer/`** — Logged-in customer portal (`dashboard.html`, `products.html`, `product-detail.html`, `cart.html`, `checkout.html`, `profile.html`, `about.html`, `contact.html`, `style.css`, `app.js`, `api.php`).
- **`Admin/`** — Admin & Staff portal (`admin-dashboard.html`, `manage-product.html`, `manage-order.html`, `manage-member.html`, `manage-category.html`, `manage-admin.html`, `sales-report.html`, `profile.html`, `style.css`, `app.js`, `api.php`).

---

## 2. Common Edits Cheat Sheet

| What you want to change | Where to edit |
| :--- | :--- |
| **Brand colors, fonts, border radius** | `:root { ... }` at the top of `Guest/style.css`, `Customer/style.css`, `Admin/style.css` |
| **MySQL database name / credentials** | `api.php` (`$host`, `$username`, `$password`, `dbname=fyp_ai`) |
| **Loyalty points earn/redeem rates** | `Customer/api.php` (`addOrder` & `cancelOrder`) and `Customer/app.js` (`renderCustomerLoyaltyCard`, `updateCheckoutSummary`) |
| **Shipping fee & free-shipping threshold** | `Customer/api.php` (`$subtotal >= 80.0 ? 0.00 : 8.00`) and `Customer/app.js` |
| **SST tax rate (currently 6%)** | `Customer/api.php` (`$subtotal * 0.06`) and `Customer/app.js` |
| **About Us team members** | `Guest/about.html` and `Customer/about.html` (images in `img/profile/`) |
| **Product image upload size/compression** | `Admin/app.js` (`processProductImageFile`, `maxDim = 700`, `<= 550000` chars for MySQL `1MB` packet safety) |
| **Support chat 30-min auto-close** | `api.php` (`autoCloseStaleInquiries`, `TIMESTAMPDIFF(MINUTE, last_staff_reply_at, NOW()) >= 30`) |
