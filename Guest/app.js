/**
 * ============================================================================
 * PETTOY STORE - GUEST MODULE (Guest/app.js)
 * ============================================================================
 * EDITING NOTES:
 * - renderGuestNav() / initGuestPage() : Guest navigation bar & auth/cart guards
 * - handleRegister() / handleUnifiedLogin() : Account registration & login
 * - initProductsPage() / renderProducts() : Catalog search & category dropdown
 * - addToCart() : Redirects unauthenticated guests to login.html
 * ============================================================================
 */
window.configureCategoryApi('Guest');

const renderGuestNav = () => {
    const uid = sessionStorage.getItem('loggedInUserId');
    const isLoggedIn = Boolean(uid && uid !== 'null');
    const cartTotalCount = isLoggedIn ? userCart.reduce((acc, item) => acc + (parseInt(item.quantity, 10) || 0), 0) : 0;
    const cartBadgeHtml = cartTotalCount > 0 ? `<span class="cart-badge">${cartTotalCount}</span>` : '';

    const navItemsHtml = `
        <li><a href="index.html">Home</a></li>
        <li><a href="about.html">About Us</a></li>
        <li><a href="products.html">Products</a></li>
        <li><a href="contact.html">Contact</a></li>
        ${isLoggedIn && cartTotalCount > 0 ? `<li><a href="cart.html" style="display: inline-flex; align-items: center; gap: 0.35rem;">Cart ${cartBadgeHtml}</a></li>` : ''}
        <li><a href="login.html" class="btn" style="padding: 0.5rem 1.5rem;">Login</a></li>
    `;

    window.renderCategoryChrome({
        homeHref: 'index.html',
        navItemsHtml,
        showCartFloat: isLoggedIn,
        defaultActiveFile: 'index.html'
    });
};

window.initGuestPage = async () => {
    await syncAuthFromServer();
    const file = getCurrentFileName();
    const uid = sessionStorage.getItem('loggedInUserId');
    const isLoggedIn = Boolean(uid && uid !== 'null');

    if ((file === 'cart.html' || file === 'checkout.html') && !isLoggedIn) {
        sessionStorage.setItem('loginPrompt', 'Please log in to view your cart and checkout.');
        window.persistFileSession();
        window.location.href = 'login.html';
        return;
    }

    renderGuestNav();
    await fetchStoreData({ fetchCart: isLoggedIn });
    renderGuestNav();

    if (file === 'login.html') {
        const promptMsg = sessionStorage.getItem('loginPrompt');
        if (promptMsg) {
            sessionStorage.removeItem('loginPrompt');
            window.persistFileSession();
            window.showToast(promptMsg, 'info');
        }
    }
};

// --- AUTHENTICATION (LOGIN & REGISTER) ---
window.checkRegisterPasswordMatch = () => {
    const pass = document.getElementById('reg-pass')?.value || '';
    const confirm = document.getElementById('reg-confirm-pass')?.value || '';
    const msg = document.getElementById('reg-password-match-msg');
    if (!msg) return;
    if (!pass && !confirm) {
        msg.textContent = '';
        return;
    }
    if (pass.length > 0 && pass.length < 6) {
        msg.textContent = 'Password must be at least 6 characters';
        msg.style.color = 'var(--danger)';
    } else if (confirm && pass === confirm) {
        msg.textContent = 'Passwords match';
        msg.style.color = 'var(--success)';
    } else if (confirm) {
        msg.textContent = 'Passwords do not match';
        msg.style.color = 'var(--danger)';
    } else {
        msg.textContent = '';
    }
};

window.handleRegister = async (event) => {
    event.preventDefault();
    const firstName = document.getElementById('reg-fname').value.trim();
    const lastName = document.getElementById('reg-lname').value.trim();
    const email = document.getElementById('reg-email').value.toLowerCase().trim();
    const password = document.getElementById('reg-pass').value;
    const confirmEl = document.getElementById('reg-confirm-pass');
    const confirmPass = confirmEl ? confirmEl.value : password;

    if (!firstName) return window.showToast('First Name is required.', 'error');
    if (password.length < 6) return window.showToast('Password must be at least 6 characters.', 'error');
    if (password !== confirmPass) return window.showToast('Passwords do not match.', 'error');

    const submitBtn = event.target?.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;
    const origText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Registering...'; }

    const newUser = { email, password, firstName, lastName };
    const result = await apiCall('register', { user: newUser });
    if (result.success) {
        window.showToast('Registration successful!');
        setTimeout(() => { window.location.href = 'login.html'; }, 800);
    } else {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
        window.showToast(result.error || 'Registration failed.', 'error');
    }
};

window.handleUnifiedLogin = async (event) => {
    event.preventDefault();
    const submitBtn = event.target?.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;
    const origText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Logging in...'; }

    const email = document.getElementById('login-email').value.toLowerCase().trim();
    const password = document.getElementById('login-pass').value;
    const result = await apiCall('login', { email, password });

    if (result.success && result.user) {
        const user = result.user;
        const role = (user.role || '').toLowerCase();
        sessionStorage.setItem('loggedInUserId', String(user.id));
        sessionStorage.setItem('loggedInEmail', user.email);
        sessionStorage.setItem('role', role);
        sessionStorage.setItem('accountType', user.account_type || ((role === 'admin' || role === 'staff') ? 'admsta' : 'users'));
        sessionStorage.setItem('isAdmin', role === 'admin' ? 'true' : 'false');
        sessionStorage.setItem('isStaff', role === 'staff' ? 'true' : 'false');
        sessionStorage.setItem('isCustomer', role === 'customer' ? 'true' : 'false');
        sessionStorage.setItem('authToken', result.token || '');
        window.persistFileSession?.();

        if (role === 'admin' || role === 'staff') {
            window.location.href = '../Admin/admin-dashboard.html';
        } else {
            window.location.href = '../Customer/dashboard.html';
        }
    } else {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
        window.showToast(result.error || 'Invalid email or password.', 'error');
    }
};

// --- STOREFRONT CARDS & CATALOG ---
const buildProductCardHtml = (p, showQtyStepper = true) => {
    const cat = localCategories.find(c => String(c.id) === String(p.category_id) || String(c.name) === String(p.category_id));
    const catName = cat ? cat.name : '';
    const catIcon = catName ? getCategoryIcon(catName) : '';
    let stockBadge = '<span class="badge badge-success"><span class="pulse-dot"></span> In Stock</span>';
    if (p.stock <= 0) stockBadge = '<span class="badge badge-danger">● Out of Stock</span>';
    else if (p.stock <= 5) stockBadge = `<span class="badge badge-warning"><span class="pulse-dot warning"></span> Only ${p.stock} Left!</span>`;

    const qtyStepperHtml = showQtyStepper ? `
        <div class="qty-stepper" style="margin-top: 0.85rem; margin-bottom: 0.75rem;">
            <button type="button" class="qty-btn" onclick="window.decreaseQty('qty-${p.id}')">−</button>
            <input type="number" id="qty-${p.id}" value="1" readonly>
            <button type="button" class="qty-btn" onclick="window.increaseQty('qty-${p.id}', ${p.stock})">+</button>
        </div>` : '';

    return `
        <div class="card">
            <div class="card-img-wrapper">
                <img src="${escapeHtml(resolveImageUrl(p.image))}" alt="${escapeHtml(p.name)}" class="card-img" onerror="window.handleImageError(this)">
                <div style="position: absolute; top: 12px; left: 12px; display: flex; gap: 6px; z-index: 2; flex-wrap: wrap;">
                    ${catName ? `<span class="badge badge-cat">${catIcon} ${escapeHtml(catName)}</span>` : ''}
                    ${stockBadge}
                </div>
            </div>
            <div class="card-body">
                <h3 style="margin-bottom: 0.25rem;">${escapeHtml(p.name)}</h3>
                <p style="color: var(--text-muted); font-size: 0.9rem; margin-bottom: 0.75rem; flex-grow: 1;">${escapeHtml(p.description)}</p>
                <div class="price" style="font-size: 1.35rem; font-weight: 800; color: var(--primary);">RM${p.price.toFixed(2)}</div>
                ${qtyStepperHtml}
                <div style="display: flex; gap: 0.5rem;${showQtyStepper ? '' : ' margin-top: 1rem;'}">
                    <button type="button" onclick="window.goToDetails('${p.id}')" class="btn btn-outline" style="flex: 1; padding: 0.6rem 0.5rem; font-size: 0.9rem;">Details</button>
                    <button type="button" onclick="window.addToCart('${p.id}'${showQtyStepper ? '' : ', 1'})" class="btn" style="flex: 1.3; padding: 0.6rem 0.5rem; font-size: 0.9rem;${p.stock < 1 ? ' opacity:0.5; cursor:not-allowed;' : ''}" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Sold Out' : '🛒 Add'}</button>
                </div>
            </div>
        </div>
    `;
};

window.initHomeFeaturedPage = () => {
    const featuredGrid = document.getElementById('home-featured-grid');
    if (featuredGrid && localProducts.length > 0) {
        featuredGrid.innerHTML = localProducts.slice(0, 3).map(p => buildProductCardHtml(p, false)).join('');
    }
};

window.initProductsPage = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const matchingCatId = window.resolveCategoryFilterMatch(urlParams.get('cat') || '');

    const filterCat = document.getElementById('filter-cat');
    if (filterCat) {
        filterCat.innerHTML = '<option value="">✨ All Categories</option>' + localCategories.map(c => {
            const catVal = String(c.id !== undefined ? c.id : c.name);
            const icon = getCategoryIcon(c.name);
            return `<option value="${catVal}" ${matchingCatId === catVal ? 'selected' : ''}>${icon} ${escapeHtml(c.name)}</option>`;
        }).join('');
        if (matchingCatId) filterCat.value = matchingCatId;
    }
    window.renderProducts();
};

window.renderProducts = () => {
    const container = document.getElementById('products-grid');
    if (!container) return;
    const search = (document.getElementById('search-prod')?.value || '').toLowerCase();
    const filterCatId = document.getElementById('filter-cat')?.value || '';

    let filtered = localProducts.filter(p =>
        String(p.name).toLowerCase().includes(search) ||
        String(p.description || '').toLowerCase().includes(search)
    );
    if (filterCatId !== '') {
        filtered = filtered.filter(p => String(p.category_id) === String(filterCatId));
    }

    const countEl = document.getElementById('products-count');
    if (countEl) {
        countEl.innerText = `${filtered.length} Product${filtered.length === 1 ? '' : 's'}`;
    }

    if (filtered.length === 0) {
        container.innerHTML = '<p class="text-center" style="grid-column: 1/-1; padding: 3rem 0; color: var(--text-muted); font-size: 1.1rem;">🔍 No pet toys match your search or filter.</p>';
        return;
    }

    container.innerHTML = filtered.map(p => buildProductCardHtml(p, true)).join('');
};

window.goToDetails = (id) => {
    window.location.href = `product-detail.html?id=${id}`;
};

window.decreaseQty = (id) => {
    const el = document.getElementById(id);
    if (el && parseInt(el.value, 10) > 1) el.value = parseInt(el.value, 10) - 1;
};

window.increaseQty = (id, max) => {
    const el = document.getElementById(id);
    if (el && parseInt(el.value, 10) < max) el.value = parseInt(el.value, 10) + 1;
};

// --- CART & GUEST CHECKOUT ---
window.addToCart = async (id, specificQty) => {
    const uid = sessionStorage.getItem('loggedInUserId');
    if (!uid || uid === 'null') {
        sessionStorage.setItem('loginPrompt', 'Please log in to add items to your cart.');
        window.persistFileSession();
        window.location.href = 'login.html';
        return;
    }

    const prod = localProducts.find(p => String(p.id) === String(id));
    if (!prod) return window.showToast('Product not found.', 'error');

    let qty = specificQty || parseInt(document.getElementById(`qty-${id}`)?.value || 1, 10);
    if (isNaN(qty) || qty < 1) qty = 1;

    const existing = userCart.find(i => String(i.id) === String(id));
    if ((existing ? existing.quantity : 0) + qty > prod.stock) {
        return window.showToast(`Max stock is ${prod.stock}.`, 'error');
    }

    if (existing) existing.quantity += qty;
    else userCart.push({ id: String(id), name: prod.name, price: prod.price, quantity: qty });

    await syncCartToDB();
    renderGuestNav();

    const badgeEl = document.querySelector('.cart-badge');
    if (badgeEl) {
        badgeEl.classList.remove('pop-anim');
        void badgeEl.offsetWidth;
        badgeEl.classList.add('pop-anim');
    }
    window.showToast(`Added ${prod.name} to cart! 🧸`);
};

window.updateCartQuantity = async (id, newQty) => {
    const item = userCart.find(i => String(i.id) === String(id));
    const prod = localProducts.find(p => String(p.id) === String(id));
    if (!item) return;
    if (!prod || prod.stock <= 0) {
        userCart = userCart.filter(i => String(i.id) !== String(id));
        await syncCartToDB();
        renderGuestNav();
        window.renderCart();
        return window.showToast(`"${item.name}" is out of stock and was removed from your cart.`, 'error');
    }
    if (newQty < 1) return;
    if (newQty > prod.stock) {
        window.showToast(`Max stock is ${prod.stock}.`, 'error');
        item.quantity = prod.stock;
    } else {
        item.quantity = newQty;
    }
    item.price = prod.price;
    await syncCartToDB();
    renderGuestNav();
    window.renderCart();
};

window.removeFromCart = async (id) => {
    userCart = userCart.filter(i => String(i.id) !== String(id));
    await syncCartToDB();
    renderGuestNav();
    window.renderCart();
    window.showToast('Item removed.');
};

window.renderCart = () => {
    const container = document.getElementById('cart-items-container');
    if (!container) return;
    let html = '';
    let subtotal = 0;

    if (userCart.length === 0) {
        html = `<tr><td colspan="5" class="text-center" style="padding: 3rem 1rem;">
            <div style="font-size: 3rem; margin-bottom: 0.75rem;">🛒</div>
            <h3 style="margin-bottom: 0.5rem; color: var(--secondary);">Your cart is currently empty</h3>
            <p style="color: var(--text-muted); margin-bottom: 1.25rem;">Looks like you haven't added any pet toys yet.</p>
            <a href="products.html" class="btn">Explore Pet Toys</a>
        </td></tr>`;
    } else {
        userCart.forEach((item) => {
            const prod = localProducts.find(p => String(p.id) === String(item.id));
            item.price = prod ? prod.price : (item.price || 0);
            const itemTotal = item.price * item.quantity;
            subtotal += itemTotal;
            const imgSrc = resolveImageUrl(prod && prod.image ? prod.image : '');

            html += `<tr>
                <td>
                    <div style="display: flex; align-items: center; gap: 1rem;">
                        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" class="cart-thumb" onerror="window.handleImageError(this)">
                        <div>
                            <strong><a href="product-detail.html?id=${item.id}" style="color: var(--secondary);">${escapeHtml(item.name)}</a></strong>
                            ${prod ? `<div style="font-size: 0.8rem; color: var(--text-muted);">Stock: ${prod.stock}</div>` : ''}
                        </div>
                    </div>
                </td>
                <td style="font-weight: 500;">RM${item.price.toFixed(2)}</td>
                <td>
                    <div class="qty-stepper">
                        <button type="button" class="qty-btn" onclick="window.updateCartQuantity('${item.id}', ${item.quantity - 1})" ${item.quantity <= 1 ? 'disabled' : ''}>−</button>
                        <input type="number" value="${item.quantity}" readonly>
                        <button type="button" class="qty-btn" onclick="window.updateCartQuantity('${item.id}', ${item.quantity + 1})" ${prod && item.quantity >= prod.stock ? 'disabled' : ''}>+</button>
                    </div>
                </td>
                <td style="font-weight: 700; color: var(--primary);">RM${itemTotal.toFixed(2)}</td>
                <td><button type="button" class="btn btn-danger" style="padding: 0.35rem 0.75rem; font-size: 0.85rem;" onclick="window.removeFromCart('${item.id}')">Remove</button></td>
            </tr>`;
        });
    }
    container.innerHTML = html;

    const shippingFee = subtotal >= 150 ? 0.00 : (subtotal > 0 ? 6.50 : 0.00);
    const tax = subtotal * 0.06;
    const finalTotal = subtotal + tax + shippingFee;

    const bannerEl = document.getElementById('cart-delivery-banner');
    if (bannerEl) {
        if (subtotal === 0) {
            bannerEl.style.display = 'none';
        } else if (subtotal >= 150) {
            bannerEl.style.display = 'block';
            bannerEl.innerHTML = `
                <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 0.75rem 1rem; color: #065f46; font-size: 0.9rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;">
                    <div style="display: flex; align-items: center; gap: 0.5rem;">
                        <span style="font-size: 1.25rem;">🎉</span>
                        <strong>Congratulations! You have unlocked FREE Nationwide Delivery!</strong>
                    </div>
                    <div class="free-shipping-progress" style="width: 140px; margin: 0;">
                        <div class="free-shipping-bar" style="width: 100%;"></div>
                    </div>
                </div>`;
        } else {
            const remaining = (150 - subtotal).toFixed(2);
            const percent = Math.min(100, Math.round((subtotal / 150) * 100));
            bannerEl.style.display = 'block';
            bannerEl.innerHTML = `
                <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 0.75rem 1rem; color: #1e40af; font-size: 0.9rem;">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.35rem; flex-wrap: wrap; gap: 0.5rem;">
                        <div>🚚 Add <strong>RM${remaining}</strong> more to qualify for <strong>FREE Nationwide Delivery</strong>!</div>
                        <span style="font-weight: 700; font-size: 0.85rem;">RM${subtotal.toFixed(2)} / RM150.00</span>
                    </div>
                    <div class="free-shipping-progress"><div class="free-shipping-bar" style="width: ${percent}%;"></div></div>
                </div>`;
        }
    }

    if (document.getElementById('cart-subtotal')) document.getElementById('cart-subtotal').innerText = `RM${subtotal.toFixed(2)}`;
    if (document.getElementById('cart-tax')) document.getElementById('cart-tax').innerText = `RM${tax.toFixed(2)}`;
    if (document.getElementById('cart-shipping')) {
        if (subtotal === 0) document.getElementById('cart-shipping').innerText = 'RM0.00';
        else if (subtotal >= 150) document.getElementById('cart-shipping').innerHTML = '<span style="color:#059669; font-weight:700;">FREE (Orders RM150+)</span>';
        else document.getElementById('cart-shipping').innerText = 'RM6.50 (Flat Rate)';
    }
    if (document.getElementById('cart-total')) document.getElementById('cart-total').innerText = `RM${finalTotal.toFixed(2)}`;

    const hasStockIssue = localProducts.length > 0 && userCart.some(item => {
        const p = localProducts.find(pr => String(pr.id) === String(item.id));
        return !p || parseInt(p.stock, 10) <= 0 || item.quantity > parseInt(p.stock, 10);
    });
    const checkoutBtn = document.querySelector('a[href="checkout.html"]');
    if (checkoutBtn) {
        const disabled = userCart.length === 0 || hasStockIssue;
        checkoutBtn.style.pointerEvents = disabled ? 'none' : 'auto';
        checkoutBtn.style.opacity = disabled ? '0.5' : '1';
        checkoutBtn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
        checkoutBtn.title = hasStockIssue ? 'Please adjust out-of-stock or excess quantity items before checkout.' : '';
    }
};

window.formatCardNumber = (input) => {
    const val = input.value.replace(/\D/g, '');
    input.value = (val.match(/.{1,4}/g)?.join(' ') || val).substring(0, 19);
};

window.initCheckoutPage = () => {
    const userId = sessionStorage.getItem('loggedInUserId');
    document.querySelectorAll('.checkout-auth-banner').forEach(el => el.remove());

    const guestWarning = document.createElement('div');
    guestWarning.className = 'checkout-auth-banner';
    guestWarning.style.cssText = 'background:#fef3c7; border:1px solid #f59e0b; color:#92400e; padding:1rem; border-radius:8px; margin-bottom:1.5rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;';

    if (userId && userId !== 'null') {
        guestWarning.innerHTML = '<span>ℹ️ You are already logged in. Complete checkout in the Customer Portal.</span> <a href="../Customer/checkout.html" class="btn" style="padding:0.4rem 1rem; font-size:0.85rem;">Go to Customer Checkout</a>';
    } else {
        guestWarning.innerHTML = '<span>⚠️ <strong>Guest Checkout:</strong> Please log in or register to place your order and track delivery.</span> <a href="login.html" class="btn" style="padding:0.4rem 1rem; font-size:0.85rem;">Login Now</a>';
    }

    const checkoutContainer = document.querySelector('main');
    if (checkoutContainer) checkoutContainer.prepend(guestWarning);

    let subtotal = 0;
    userCart.forEach(i => {
        const prod = localProducts.find(p => String(p.id) === String(i.id));
        if (prod) i.price = prod.price;
        subtotal += (i.price || 0) * i.quantity;
    });

    const shippingFee = subtotal >= 150 ? 0.00 : (subtotal > 0 ? 6.50 : 0.00);
    const tax = subtotal * 0.06;
    const total = subtotal + tax + shippingFee;

    if (document.getElementById('checkout-subtotal-display')) document.getElementById('checkout-subtotal-display').innerText = `RM${subtotal.toFixed(2)}`;
    if (document.getElementById('checkout-shipping-display')) document.getElementById('checkout-shipping-display').innerText = shippingFee === 0 ? 'FREE (Orders RM150+)' : 'RM6.50 (Flat Rate)';
    if (document.getElementById('checkout-tax-display')) document.getElementById('checkout-tax-display').innerText = `RM${tax.toFixed(2)}`;
    if (document.getElementById('checkout-total-display')) document.getElementById('checkout-total-display').innerText = `RM${total.toFixed(2)}`;
};

window.handleCheckout = async (event) => {
    event.preventDefault();
    const userId = sessionStorage.getItem('loggedInUserId');
    if (userId && userId !== 'null') {
        window.location.href = '../Customer/checkout.html';
        return;
    }
    window.showToast('Please log in as a customer to complete your order.', 'error');
    setTimeout(() => { window.location.href = 'login.html'; }, 900);
};

// --- PRODUCT DETAIL, PLAY GUIDE & REVIEWS ---
const getToyPlayGuide = (productName = '', categoryName = '') => {
    const name = String(productName).toLowerCase();
    const cat = String(categoryName).toLowerCase();

    if (cat.includes('chew') || name.includes('chew') || name.includes('bone') || name.includes('kong') || name.includes('antler')) {
        return {
            bestFor: 'Heavy Chewer (Power Play)',
            durability: 'Toughness Rating: 9 / 10',
            care: 'Dishwasher Safe / Hand Wash',
            playStyle: 'Treat-Dispensing & Dental Care',
            pairing: 'Pair with Dental Ridge Teething Bone or Braided Cotton Rope Tug for complete jaw exercise.',
            pairIds: ['2', '3']
        };
    }
    if (cat.includes('plush') || name.includes('plush') || name.includes('squeak') || name.includes('duck') || name.includes('hedgehog') || name.includes('octopus')) {
        return {
            bestFor: 'Gentle to Moderate Cuddler',
            durability: 'Toughness Rating: 6 / 10',
            care: 'Reinforced Double-Stitched',
            playStyle: 'Acoustic Squeakers & Crinkle',
            pairing: 'Pair with Squeaky Plush Duck or Multi-Squeaker Canvas Octopus for cuddle & thrash play.',
            pairIds: ['4', '21']
        };
    }
    if (cat.includes('puzzle') || cat.includes('interactive') || name.includes('puzzle') || name.includes('snuffle') || name.includes('laser ball') || name.includes('wobble') || name.includes('wheel')) {
        return {
            bestFor: 'Mental Stimulation & Brain Gym',
            durability: 'Skill Level: 2 (Intermediate)',
            care: 'Wipe Clean with Damp Cloth',
            playStyle: 'Dry Kibble & Treat Compatible',
            pairing: 'Pair with Interactive Treat Maze Board and Snuffle Foraging Mat for mental enrichment.',
            pairIds: ['5', '10']
        };
    }
    if (cat.includes('wand') || cat.includes('feather') || name.includes('wand') || name.includes('catnip') || name.includes('tunnel') || name.includes('teaser') || name.includes('scratching')) {
        return {
            bestFor: 'High Agility Pounce & Chaser',
            durability: 'Activity Level: High Energy',
            care: '100% Organic Catnip Infused',
            playStyle: 'Predatory Hunting Enrichment',
            pairing: 'Pair with Telescopic Feather Wand and Collapsible 3-Way Cat Play Tunnel for cardio chasing.',
            pairIds: ['6', '13']
        };
    }
    if (cat.includes('ball') || cat.includes('rope') || cat.includes('fetch') || name.includes('ball') || name.includes('rope') || name.includes('flyer') || name.includes('disc')) {
        return {
            bestFor: 'Active Retriever & Tugger',
            durability: 'Toughness Rating: 8.5 / 10',
            care: 'Pet-Safe Natural Cotton/Rubber',
            playStyle: 'Outdoor Fetch & Cardio Play',
            pairing: 'Pair with High-Bounce Tennis Balls (3-Pack) and Soft-Edge Aerobic Fetch Flyer Disc.',
            pairIds: ['8', '9']
        };
    }
    return {
        bestFor: 'All Breeds & Play Styles',
        durability: 'Toughness Rating: 7 / 10',
        care: 'BPA-Free Non-Toxic Material',
        playStyle: 'Enrichment & Active Play',
        pairing: 'Pair with our best-selling KONG Rubber Chew and Treat Dispenser.',
        pairIds: ['1', '5']
    };
};

window.initProductDetailPage = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const id = String(urlParams.get('id'));
    const p = localProducts.find(x => String(x.id) === id);

    if (!p) {
        if (document.getElementById('breadcrumb-name')) document.getElementById('breadcrumb-name').innerText = 'Not Found';
        if (document.getElementById('detail-cat-badge')) document.getElementById('detail-cat-badge').innerText = 'Unavailable';
        const sb = document.getElementById('detail-stock-badge');
        if (sb) { sb.className = 'badge badge-danger'; sb.innerText = '● Not Found'; }
        if (document.getElementById('detail-price')) document.getElementById('detail-price').innerText = '';
        if (document.getElementById('detail-image')) document.getElementById('detail-image').src = PLACEHOLDER_IMAGE;
        document.getElementById('detail-name').innerText = 'Product not found';
        document.getElementById('detail-desc').innerHTML = '<p>This product may have been removed or the link is invalid. <a href="products.html">Return to catalog</a>.</p>';
        if (document.getElementById('detail-add-btn')) document.getElementById('detail-add-btn').disabled = true;
        if (document.getElementById('care-grid-container')) document.getElementById('care-grid-container').style.display = 'none';
        if (document.getElementById('pairing-section')) document.getElementById('pairing-section').style.display = 'none';
        if (document.getElementById('add-review-box')) document.getElementById('add-review-box').style.display = 'none';
        return;
    }

    const cat = localCategories.find(c => String(c.id) === String(p.category_id) || String(c.name) === String(p.category_id));
    const catName = cat ? cat.name : 'Pet Toys';

    if (document.getElementById('breadcrumb-name')) document.getElementById('breadcrumb-name').innerText = p.name;
    if (document.getElementById('detail-cat-badge')) document.getElementById('detail-cat-badge').innerHTML = `${getCategoryIcon(catName)} ${escapeHtml(catName)}`;

    const stockBadgeEl = document.getElementById('detail-stock-badge');
    if (stockBadgeEl) {
        if (p.stock <= 0) {
            stockBadgeEl.className = 'badge badge-danger';
            stockBadgeEl.innerHTML = '● Out of Stock';
        } else if (p.stock <= 5) {
            stockBadgeEl.className = 'badge badge-warning';
            stockBadgeEl.innerHTML = `<span class="pulse-dot warning"></span> Only ${p.stock} Left!`;
        } else {
            stockBadgeEl.className = 'badge badge-success';
            stockBadgeEl.innerHTML = '<span class="pulse-dot"></span> In Stock';
        }
    }

    document.getElementById('detail-name').innerText = p.name;
    document.getElementById('detail-price').innerText = 'RM' + p.price.toFixed(2);
    document.getElementById('detail-desc').innerHTML = `<p>${escapeHtml(p.description)}</p>`;

    const imgEl = document.getElementById('detail-image');
    if (imgEl) {
        imgEl.src = resolveImageUrl(p.image);
        imgEl.onerror = () => window.handleImageError(imgEl);
    }

    const qtyInput = document.getElementById('detail-qty');
    if (qtyInput) qtyInput.max = p.stock;
    if (document.getElementById('detail-qty-inc')) document.getElementById('detail-qty-inc').onclick = () => window.increaseQty('detail-qty', p.stock);

    const addBtn = document.getElementById('detail-add-btn');
    if (addBtn) {
        addBtn.onclick = () => window.addToCart(p.id, parseInt(document.getElementById('detail-qty')?.value || 1, 10));
        if (p.stock < 1) {
            addBtn.disabled = true;
            addBtn.style.opacity = '0.5';
            addBtn.style.cursor = 'not-allowed';
            addBtn.innerText = 'Sold Out';
        }
    }

    const guide = getToyPlayGuide(p.name, catName);
    const careGrid = document.getElementById('care-grid-container');
    if (careGrid) {
        careGrid.innerHTML = `
            <div class="care-card"><div class="care-icon">🛡️</div><div class="care-title">Durability</div><div class="care-val">${escapeHtml(guide.durability)}</div></div>
            <div class="care-card"><div class="care-icon">🧼</div><div class="care-title">Care & Wash</div><div class="care-val">${escapeHtml(guide.care)}</div></div>
            <div class="care-card"><div class="care-icon">🎯</div><div class="care-title">Play Style</div><div class="care-val">${escapeHtml(guide.playStyle)}</div></div>
            <div class="care-card"><div class="care-icon">🐾</div><div class="care-title">Best For</div><div class="care-val">${escapeHtml(guide.bestFor)}</div></div>
        `;
    }

    const pairingSection = document.getElementById('pairing-section');
    const pairingText = document.getElementById('pairing-text');
    const pairingContainer = document.getElementById('pairing-items-container');
    if (pairingSection && pairingText && pairingContainer) {
        pairingText.textContent = guide.pairing;
        let paired = guide.pairIds.length > 0
            ? localProducts.filter(item => guide.pairIds.includes(String(item.id)) && String(item.id) !== String(p.id))
            : [];
        if (paired.length === 0) {
            paired = localProducts.filter(item => String(item.id) !== String(p.id)).slice(0, 2);
        }
        if (paired.length > 0) {
            pairingContainer.innerHTML = paired.map(item => `
                <div style="background: white; border: 1px solid #bbf7d0; border-radius: var(--radius-sm); padding: 0.65rem 0.85rem; display: flex; align-items: center; gap: 0.75rem; flex: 1; min-width: 210px;">
                    <img src="${escapeHtml(resolveImageUrl(item.image))}" alt="${escapeHtml(item.name)}" style="width: 44px; height: 44px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border-color);" onerror="window.handleImageError(this)">
                    <div style="flex-grow: 1;">
                        <div style="font-weight: 700; font-size: 0.88rem; color: var(--secondary);">${escapeHtml(item.name)}</div>
                        <div style="font-weight: 800; font-size: 0.82rem; color: var(--primary);">RM${item.price.toFixed(2)}</div>
                    </div>
                    <button type="button" class="btn" style="padding: 0.35rem 0.65rem; font-size: 0.8rem;${item.stock < 1 ? ' opacity:0.5; cursor:not-allowed;' : ''}" onclick="window.addToCart('${item.id}', 1)" ${item.stock < 1 ? 'disabled' : ''}>
                        ${item.stock < 1 ? 'Sold Out' : '+ Add'}
                    </button>
                </div>
            `).join('');
        } else {
            pairingSection.style.display = 'none';
        }
    }

    window.renderProductReviews(p.id);
};

window.setStarRating = (score) => {
    const hiddenInput = document.getElementById('review-rating');
    if (hiddenInput) hiddenInput.value = score;
    const picker = document.getElementById('star-picker');
    if (!picker) return;
    picker.querySelectorAll('span').forEach((star, idx) => {
        star.className = idx < score ? 'star-gold' : 'star-muted';
    });
};

window.handleSubmitProductReview = async (event) => {
    event.preventDefault();
    window.showToast('Please log in as a customer to submit a review.', 'error');
    setTimeout(() => { window.location.href = 'login.html'; }, 900);
};

window.renderProductReviews = (productId) => {
    const listEl = document.getElementById('product-reviews-list');
    const summaryStars = document.getElementById('avg-stars');
    const summaryScore = document.getElementById('avg-score');
    const summaryCount = document.getElementById('reviews-count');
    if (!listEl) return;

    const reviews = localComments.filter(c => String(c.product_id) === String(productId));

    if (reviews.length === 0) {
        listEl.innerHTML = `
            <div style="background: var(--bg-light); border: 1.5px dashed var(--border-color); border-radius: var(--radius); padding: 2rem; text-align: center;">
                <div style="font-size: 2.2rem; margin-bottom: 0.5rem;">🧸 ⭐</div>
                <h4 style="margin-bottom: 0.25rem; color: var(--secondary);">No Reviews Yet</h4>
                <p style="color: var(--text-muted); font-size: 0.9rem; margin-bottom: 0;">Be the first pet parent to share play notes and toy feedback!</p>
            </div>`;
        if (summaryStars) summaryStars.innerHTML = '★★★★★';
        if (summaryScore) summaryScore.textContent = '5.0';
        if (summaryCount) summaryCount.textContent = '(0 reviews)';
        return;
    }

    const totalStars = reviews.reduce((sum, r) => sum + (parseInt(r.rating, 10) || 5), 0);
    const avgRating = (totalStars / reviews.length).toFixed(1);
    if (summaryScore) summaryScore.textContent = avgRating;
    if (summaryCount) summaryCount.textContent = `(${reviews.length} review${reviews.length > 1 ? 's' : ''})`;
    if (summaryStars) {
        const rounded = Math.round(avgRating);
        let starStr = '';
        for (let i = 1; i <= 5; i++) starStr += `<span class="${i <= rounded ? 'star-gold' : 'star-muted'}">★</span>`;
        summaryStars.innerHTML = starStr;
    }

    listEl.innerHTML = reviews.map(c => {
        const rScore = parseInt(c.rating, 10) || 5;
        let starHtml = '';
        for (let i = 1; i <= 5; i++) starHtml += `<span class="${i <= rScore ? 'star-gold' : 'star-muted'}">★</span>`;
        const userName = (c.firstName || c.lastName) ? `${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)}` : 'Verified Buyer';

        return `
            <div class="review-item">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
                    <div style="font-size: 1.1rem;">${starHtml}</div>
                    <span style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(formatOrderDate(c.date))}</span>
                </div>
                <h4 style="margin-bottom: 0.25rem; color: var(--secondary); font-size: 1rem;">${escapeHtml(c.title)}</h4>
                <div style="font-size: 0.82rem; color: #059669; font-weight: 600; margin-bottom: 0.5rem;">
                    ✓ ${escapeHtml(userName)} <span style="color: var(--text-muted); font-weight: 400;">· Verified PetToy Store Customer</span>
                </div>
                <p style="color: var(--text-dark); font-size: 0.92rem; line-height: 1.5; margin-bottom: 0;">${escapeHtml(c.body)}</p>
            </div>`;
    }).join('');
};
