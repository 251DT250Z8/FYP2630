/**
 * ============================================================================
 * PETTOY STORE - SHARED FRONTEND CORE (app.js)
 * ============================================================================
 * EDITING NOTES:
 * - Global arrays synced from MySQL via fetchStoreData():
 *     localAdmsta, localUsers, localCategories, localProducts,
 *     localOrders, localComments, localInquiries, localInquiryMessages,
 *     localLoyaltyTransactions, userCart
 * - Key shared helpers:
 *     configureCategoryApi(folder) -> points API_URL to Guest/Customer/Admin api.php
 *     apiCall(action, payload)     -> sends POST JSON + authToken to PHP API
 *     formatMyPhoneDigits(raw)     -> formats Malaysian 10-digit phone (2-4-4)
 *     renderCategoryChrome(...)    -> renders shared top navbar & footer
 * ============================================================================
 */
const isFileProtocol = window.location.protocol === 'file:';
const FETCH_CREDENTIALS = isFileProtocol ? 'omit' : 'include';
const PLACEHOLDER_IMAGE = 'https://placehold.co/400x300/e2e8f0/64748b?text=No+Image';

let API_URL = 'api.php';
let activeCategoryFolder = 'Guest';

let localAdmsta = [];
let localUsers = [];
let localProducts = [];
let localCategories = [];
let localOrders = [];
let localComments = [];
let localInquiries = [];
let localInquiryMessages = [];
let localLoyaltyTransactions = [];
let userCart = [];

window.configureCategoryApi = (folderName) => {
    activeCategoryFolder = folderName;
    const match = window.location.pathname.match(/\/([^/]+)\/(?:Guest|Customer|Admin)\//i);
    const projectFolder = match ? match[1] : 'FYP_AI';
    API_URL = isFileProtocol
        ? `http://localhost/Coding/${projectFolder}/${folderName}/api.php`
        : 'api.php';
};

const getCurrentFileName = () => {
    const parts = window.location.pathname.split('/');
    const last = parts[parts.length - 1] || '';
    return last.split('?')[0].split('#')[0];
};

const escapeHtml = (str) => {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

const resolveImageUrl = (src) => {
    if (!src) return PLACEHOLDER_IMAGE;
    const trimmed = String(src).trim();
    if (!trimmed) return PLACEHOLDER_IMAGE;
    if (/^(https?:|data:|blob:|\/|\.\.\/)/i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('img/')) return `../${trimmed}`;
    return trimmed;
};

window.handleImageError = (img, placeholder = PLACEHOLDER_IMAGE) => {
    img.onerror = null;
    img.src = placeholder;
};

window.formatMyPhoneDigits = (raw) => {
    const digits = String(raw || '').replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
    return `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
};

window.bindMyPhoneInput = (el) => {
    if (!el || el.dataset.myPhoneBound === '1') return;
    el.dataset.myPhoneBound = '1';
    el.maxLength = 12;
    el.placeholder = '12 3456 7890';
    el.addEventListener('input', () => {
        const formatted = window.formatMyPhoneDigits(el.value);
        if (el.value !== formatted) el.value = formatted;
    });
    if (el.value) el.value = window.formatMyPhoneDigits(el.value);
};

window.parseSqlDate = (dateValue) => {
    if (!dateValue) return new Date(NaN);
    if (dateValue instanceof Date) return dateValue;
    const str = String(dateValue).trim();
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(str)
        ? str.replace(' ', 'T')
        : str;
    return new Date(normalized);
};

window.copyTextToClipboard = (text, okMsg = 'Copied to clipboard!') => {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
            () => window.showToast(okMsg),
            () => window.showToast('Copy not supported by browser.', 'error')
        );
    } else {
        window.showToast('Copy not supported by browser.', 'error');
    }
};

const formatOrderDate = (dateValue) => {
    const d = window.parseSqlDate(dateValue);
    if (isNaN(d.getTime())) return String(dateValue);
    return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const getCategoryIcon = (catName = '') => {
    const lower = String(catName).toLowerCase();
    if (lower.includes('chew') || lower.includes('teething') || lower.includes('bone') || lower.includes('kong')) return '🦴';
    if (lower.includes('plush') || lower.includes('squeak') || lower.includes('soft') || lower.includes('cuddle')) return '🧸';
    if (lower.includes('puzzle') || lower.includes('interactive') || lower.includes('mental') || lower.includes('maze') || lower.includes('snuffle')) return '🧩';
    if (lower.includes('wand') || lower.includes('feather') || lower.includes('laser') || lower.includes('chaser') || lower.includes('teaser') || lower.includes('catnip')) return '🪶';
    if (lower.includes('ball') || lower.includes('rope') || lower.includes('fetch') || lower.includes('flyer') || lower.includes('disc') || lower.includes('tennis')) return '🎾';
    if (lower.includes('dog') || lower.includes('canine') || lower.includes('puppy')) return '🐕';
    if (lower.includes('cat') || lower.includes('feline') || lower.includes('kitten')) return '🐈';
    if (lower.includes('hamster') || lower.includes('small pet') || lower.includes('rodent') || lower.includes('wheel')) return '🐹';
    return '🧸';
};

window.showToast = (message, type = 'success') => {
    const container = document.getElementById('toast-container');
    if (!container) return alert(message);
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    const closeBtn = document.createElement('strong');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'cursor:pointer; margin-left:10px;';
    closeBtn.onclick = () => toast.remove();
    toast.appendChild(msgSpan);
    toast.appendChild(closeBtn);
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
};

window.togglePassword = (inputId, spanEl) => {
    const input = document.getElementById(inputId);
    if (!input) return;
    if (input.type === 'password') {
        input.type = 'text';
        spanEl.innerText = 'Hide';
    } else {
        input.type = 'password';
        spanEl.innerText = 'Show';
    }
};

const FILE_SESSION_PREFIX = 'PETTOY_FILE_SESSION:';
const FILE_SESSION_KEYS = ['loggedInUserId', 'loggedInEmail', 'role', 'isAdmin', 'isStaff', 'isCustomer', 'authToken', 'guestCart'];

const isFileOrigin = () => window.location.protocol === 'file:';

const clearSessionAuthKeys = () => {
    ['loggedInUserId', 'loggedInEmail', 'role', 'isAdmin', 'isStaff', 'isCustomer', 'authToken'].forEach(k => sessionStorage.removeItem(k));
};

window.persistFileSession = () => {
    if (!isFileOrigin()) return;
    try {
        const snapshot = {};
        FILE_SESSION_KEYS.forEach(k => {
            const val = sessionStorage.getItem(k);
            if (val !== null) snapshot[k] = val;
        });
        window.name = Object.keys(snapshot).length > 0 ? FILE_SESSION_PREFIX + JSON.stringify(snapshot) : '';
    } catch (e) {}
};

(() => {
    if (!isFileOrigin()) return;
    try {
        if (typeof window.name === 'string' && window.name.startsWith(FILE_SESSION_PREFIX)) {
            const parsed = JSON.parse(window.name.slice(FILE_SESSION_PREFIX.length));
            if (parsed && typeof parsed === 'object') {
                FILE_SESSION_KEYS.forEach(k => {
                    if (Object.prototype.hasOwnProperty.call(parsed, k) && sessionStorage.getItem(k) === null) {
                        sessionStorage.setItem(k, String(parsed[k]));
                    }
                });
            }
        }
    } catch (e) {}
    window.addEventListener('pagehide', window.persistFileSession);
})();

const apiCall = async (action, data = {}) => {
    try {
        const userId = sessionStorage.getItem('loggedInUserId');
        const authToken = sessionStorage.getItem('authToken');
        const payload = { action, ...data };
        if (userId && !payload.user_id) {
            payload.user_id = userId;
        }
        if (authToken && !payload.auth_token) {
            payload.auth_token = authToken;
        }
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: FETCH_CREDENTIALS,
            body: JSON.stringify(payload)
        });
        const text = await res.text();
        try {
            return JSON.parse(text);
        } catch (err) {
            return { success: false, error: 'Invalid JSON response from server.' };
        }
    } catch (e) {
        return { success: false, error: 'Server communication error.' };
    }
};

const readGuestCartFromSession = () => {
    try {
        const raw = sessionStorage.getItem('guestCart');
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
};

const syncCartToDB = async () => {
    const userId = sessionStorage.getItem('loggedInUserId');
    if (userId && userId !== 'null') {
        await apiCall('updateCart', { user_id: userId, cart: userCart });
    } else {
        sessionStorage.setItem('guestCart', JSON.stringify(userCart));
        window.persistFileSession();
    }
};

const fetchStoreData = async ({ fetchCart = false } = {}) => {
    try {
        const authToken = sessionStorage.getItem('authToken') || '';
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: FETCH_CREDENTIALS,
            body: JSON.stringify({ action: 'getAll', auth_token: authToken })
        });
        const text = await res.text();

        let data;
        try {
            data = JSON.parse(text);
        } catch (err) {
            console.error('Failed to parse API Response:', text);
            window.showToast('Backend Error: PHP returned invalid response.', 'error');
            return;
        }

        if (data.error) {
            window.showToast('Database Error: ' + data.error, 'error');
            return;
        }

        localAdmsta = (data.admsta || []).map(a => ({
            ...a,
            id: parseInt(a.id, 10),
            role: (a.role || 'staff').toLowerCase(),
            account_type: 'admsta',
            addr1: a.addr1 || ''
        }));

        localUsers = (data.users || []).map(u => ({
            ...u,
            id: parseInt(u.id, 10),
            role: 'customer',
            account_type: 'users',
            loyalty_points: parseInt(u.loyalty_points, 10) || 0,
            addr1: u.addr1 || u.add1 || ''
        }));

        localCategories = (data.categories || []).map(c => ({ ...c, id: parseInt(c.id, 10) }));

        localProducts = (data.products || []).map(p => ({
            ...p,
            id: String(p.id),
            category_id: String(p.category_id ?? ''),
            price: parseFloat(p.price) || 0,
            stock: parseInt(p.stock, 10) || 0,
            description: p.description || p.desc || ''
        }));

        localOrders = (data.orders || []).map(o => {
            let items = o.items;
            if (typeof items === 'string') {
                try { items = JSON.parse(items); } catch (e) { items = []; }
            }
            if (!Array.isArray(items)) items = [];
            const subtotal = items.reduce((sum, it) => sum + ((parseFloat(it.price) || 0) * (parseInt(it.quantity, 10) || 1)), 0);
            const fee = o.shipping_fee !== undefined && o.shipping_fee !== null
                ? parseFloat(o.shipping_fee)
                : (subtotal >= 150 ? 0.00 : 6.50);
            return {
                ...o,
                id: String(o.id),
                user_id: String(o.user_id),
                total: parseFloat(o.total) || 0,
                points_redeemed: parseInt(o.points_redeemed, 10) || 0,
                points_discount: parseFloat(o.points_discount) || 0,
                points_earned: parseInt(o.points_earned, 10) || 0,
                items,
                shipping_name: o.shipping_name || o.paymentName || 'Valued Customer',
                shipping_phone: o.shipping_phone || '',
                shipping_address: o.shipping_address || '',
                shipping_city: o.shipping_city || 'Melaka',
                shipping_state: o.shipping_state || 'Melaka',
                shipping_postcode: o.shipping_postcode || '75000',
                shipping_fee: fee,
                tracking_number: o.tracking_number || `JT-MY-${String(o.id).padStart(8, '0')}`,
                courier: o.courier || 'J&T Express'
            };
        });

        localComments = (data.comments || []).map(c => ({
            ...c,
            id: String(c.id),
            product_id: String(c.product_id),
            user_id: String(c.user_id),
            rating: parseInt(c.rating, 10) || 5
        }));

        localInquiries = (data.inquiries || []).map(inq => ({
            ...inq,
            id: String(inq.id)
        }));

        localInquiryMessages = (data.inquiry_messages || []).map(m => ({
            ...m,
            id: String(m.id),
            inquiry_id: String(m.inquiry_id)
        }));

        localLoyaltyTransactions = (data.loyalty_transactions || []).map(t => ({
            ...t,
            id: String(t.id),
            user_id: String(t.user_id),
            points_change: parseInt(t.points_change, 10) || 0
        }));

        const userId = sessionStorage.getItem('loggedInUserId');
        const sanitizeCartItems = (items) => {
            if (!Array.isArray(items)) return { cart: [], changed: true };
            if (localProducts.length === 0) return { cart: items, changed: false };
            let changed = false;
            const merged = [];
            items.forEach(item => {
                if (!item || !item.id) { changed = true; return; }
                const prod = localProducts.find(p => String(p.id) === String(item.id));
                const maxStock = prod ? parseInt(prod.stock, 10) : 0;
                if (!prod || maxStock <= 0) { changed = true; return; }
                const rawQty = parseInt(item.quantity, 10) || 1;
                const clampedQty = Math.max(1, Math.min(rawQty, maxStock));
                if (clampedQty !== rawQty) changed = true;
                const existing = merged.find(m => String(m.id) === String(prod.id));
                if (existing) {
                    const combinedQty = Math.min(existing.quantity + clampedQty, maxStock);
                    if (combinedQty !== existing.quantity + clampedQty) changed = true;
                    existing.quantity = combinedQty;
                    changed = true;
                } else {
                    merged.push({ ...item, id: prod.id, quantity: clampedQty });
                }
            });
            return { cart: merged, changed };
        };

        if (fetchCart) {
            if (userId && userId !== 'null') {
                const cartRes = await apiCall('getCart', { user_id: userId });
                userCart = (cartRes.success && Array.isArray(cartRes.cart)) ? cartRes.cart : [];

                const pendingGuestCart = readGuestCartFromSession();
                let needsSync = false;
                if (pendingGuestCart.length > 0) {
                    pendingGuestCart.forEach(gItem => {
                        const existing = userCart.find(i => String(i.id) === String(gItem.id));
                        if (existing) existing.quantity += (parseInt(gItem.quantity, 10) || 1);
                        else userCart.push({ ...gItem });
                    });
                    sessionStorage.removeItem('guestCart');
                    window.persistFileSession();
                    needsSync = true;
                }
                const sanitized = sanitizeCartItems(userCart);
                userCart = sanitized.cart;
                if (needsSync || sanitized.changed) {
                    await syncCartToDB();
                }
            } else {
                const sanitized = sanitizeCartItems(readGuestCartFromSession());
                userCart = sanitized.cart;
                if (sanitized.changed) {
                    if (userCart.length > 0) sessionStorage.setItem('guestCart', JSON.stringify(userCart));
                    else sessionStorage.removeItem('guestCart');
                    window.persistFileSession();
                }
            }
        }
    } catch (e) {
        console.error('Fetch failed.', e);
        window.showToast('Network Error: Could not connect to API.', 'error');
    }
};

const syncAuthFromServer = async () => {
    try {
        const authCheck = await apiCall('checkAuth');
        if (authCheck.success && authCheck.authenticated && authCheck.user) {
            const u = authCheck.user;
            const role = (u.role || '').toLowerCase();
            sessionStorage.setItem('loggedInUserId', String(u.id));
            sessionStorage.setItem('loggedInEmail', u.email);
            sessionStorage.setItem('role', role);
            sessionStorage.setItem('accountType', u.account_type || ((role === 'admin' || role === 'staff') ? 'admsta' : 'users'));
            sessionStorage.setItem('isAdmin', role === 'admin' ? 'true' : 'false');
            sessionStorage.setItem('isStaff', role === 'staff' ? 'true' : 'false');
            sessionStorage.setItem('isCustomer', role === 'customer' ? 'true' : 'false');
            const resolvedToken = authCheck.token || authCheck.user?.token;
            if (resolvedToken) sessionStorage.setItem('authToken', resolvedToken);
            window.persistFileSession();
        } else if (authCheck.success && !authCheck.authenticated) {
            clearSessionAuthKeys();
            window.persistFileSession();
        }
    } catch (e) {}
};

window.handleLogout = async (redirectUrl = '../Guest/index.html') => {
    try { await apiCall('logout'); } catch (e) {}
    sessionStorage.clear();
    if (isFileOrigin()) window.name = '';
    window.location.href = redirectUrl;
};

window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        window.location.reload();
    }
});

window.resolveCategoryFilterMatch = (catParam) => {
    const q = String(catParam || '').trim().toLowerCase();
    if (!q) return '';
    const match = localCategories.find(c => String(c.id).toLowerCase() === q)
        || localCategories.find(c => String(c.name || '').toLowerCase() === q)
        || localCategories.find(c => String(c.name || '').toLowerCase().includes(q) || q.includes(String(c.name || '').toLowerCase()));
    return match ? String(match.id !== undefined ? match.id : match.name) : '';
};

window.setSelectValueCaseInsensitive = (el, desiredVal, fallbackVal = '') => {
    if (!el) return;
    const raw = String(desiredVal || '').trim();
    const target = raw || fallbackVal;
    const opts = Array.from(el.options || []);
    const found = opts.find(opt => opt.value.toLowerCase() === target.toLowerCase());
    if (found) {
        el.value = found.value;
    } else if (raw && el.tagName === 'SELECT') {
        const extra = document.createElement('option');
        extra.value = raw;
        extra.textContent = raw;
        el.appendChild(extra);
        el.value = raw;
    } else {
        el.value = fallbackVal;
    }
};

window.handleContactFormSubmit = async (event, preserveEmail = false) => {
    event.preventDefault();
    const form = event.target;
    if (!form) return;
    const nameEl = document.getElementById('contact-name');
    const emailEl = document.getElementById('contact-email');
    const msgEl = document.getElementById('contact-message');
    const name = nameEl?.value.trim() || '';
    const email = emailEl?.value.trim() || '';
    const message = msgEl?.value.trim() || '';

    if (!name || !email || !message) {
        return window.showToast('Please enter your name, email, and message.', 'error');
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;
    const origText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending...'; }

    try {
        const res = await apiCall('submitContact', { inquiry: { name, email, message } });
        if (res.success) {
            window.showToast('Message received! Our support team has saved your inquiry.');
            const savedEmail = preserveEmail ? (sessionStorage.getItem('loggedInEmail') || email) : '';
            form.reset();
            if (preserveEmail && emailEl && savedEmail) {
                emailEl.value = savedEmail;
            }
        } else {
            window.showToast(res.error || 'Failed to send message.', 'error');
        }
    } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
    }
};

window.renderCategoryChrome = ({ homeHref, navItemsHtml, showCartFloat = false, defaultActiveFile = 'index.html' }) => {
    const headerEl = document.querySelector('header');
    const currentFile = getCurrentFileName() || defaultActiveFile;
    const cartTotalCount = userCart.reduce((acc, item) => acc + (parseInt(item.quantity, 10) || 0), 0);

    if (headerEl) {
        headerEl.innerHTML = `
            <div class="nav-container">
                <a href="${homeHref}" class="logo"><span style="font-size: 1.5rem;">🧸</span> PetToy Store</a>
                <nav>
                    <ul>${navItemsHtml}</ul>
                </nav>
            </div>
        `;

        headerEl.querySelectorAll('nav ul li a').forEach(link => {
            const href = link.getAttribute('href');
            if (href === currentFile) {
                link.classList.add('active-nav-link');
            }
        });
    }

    let mobileCartFloat = document.getElementById('mobile-cart-float');
    if (showCartFloat) {
        if (!mobileCartFloat) {
            mobileCartFloat = document.createElement('a');
            mobileCartFloat.id = 'mobile-cart-float';
            mobileCartFloat.className = 'mobile-cart-float';
            mobileCartFloat.href = 'cart.html';
            document.body.appendChild(mobileCartFloat);
        }
        mobileCartFloat.innerHTML = `🛒${cartTotalCount > 0 ? `<span class="cart-badge" style="position: absolute; top: -5px; right: -5px; font-size: 0.72rem; width: 22px; height: 22px;">${cartTotalCount}</span>` : ''}`;
    } else if (mobileCartFloat) {
        mobileCartFloat.remove();
    }

    const footerEl = document.querySelector('footer');
    if (footerEl) {
        footerEl.innerHTML = `<p>&copy; 2026 PetToy Store. All rights reserved.</p>`;
    }
};
