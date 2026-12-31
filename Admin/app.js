/**
 * ============================================================================
 * PETTOY STORE - ADMIN & STAFF MODULE (Admin/app.js)
 * ============================================================================
 * EDITING NOTES:
 * - renderAdminNav() / initAdminPage() : Admin navbar + low-stock badge + customer redirect
 * - initAdminDashboard() / openAdminChatModal() : KPIs, low-stock table & support chat
 * - renderAdminUsers() / adminAddAdminStaff()   : admsta (Staff/Admin) vs users (Customer)
 * - processProductImageFile() : Drag/drop/paste image compression (<=550KB Base64)
 * - renderAdminOrders()       : Order fulfillment (Processing -> Shipped -> Delivered)
 * - updateChart() / printSalesReport() : Monthly/yearly revenue Chart.js + print PNG
 * ============================================================================
 */
window.configureCategoryApi('Admin');

const getEffectiveAdminRole = () => {
    const isLoggedIn = Boolean(sessionStorage.getItem('loggedInUserId'));
    if (!isLoggedIn) return 'preview';
    return (sessionStorage.getItem('role') || 'customer').toLowerCase();
};

const renderAdminNav = () => {
    const role = getEffectiveAdminRole();
    const canViewAdminPages = role === 'admin' || role === 'preview';
    const isLoggedIn = Boolean(sessionStorage.getItem('loggedInUserId'));
    const authActionLink = isLoggedIn
        ? `<li><a href="javascript:void(0)" onclick="window.handleLogout('../Guest/index.html')" style="color: #fca5a5;">Logout</a></li>`
        : `<li><a href="../Guest/login.html" class="btn" style="padding: 0.45rem 1.2rem;">Login</a></li>`;

    const lowStockCount = localProducts.filter(p => (parseInt(p.stock, 10) || 0) <= 5).length;
    const lowStockBadge = lowStockCount > 0 ? `<span class="nav-alert-badge" title="${lowStockCount} low-stock item(s)">${lowStockCount}</span>` : '';

    const navItemsHtml = `
        <li><a href="admin-dashboard.html">Dashboard</a></li>
        <li><a href="manage-product.html" style="display:inline-flex; align-items:center;">Products ${lowStockBadge}</a></li>
        <li><a href="manage-order.html">Orders</a></li>
        <li><a href="manage-member.html">Customers</a></li>
        <li><a href="manage-category.html">Categories</a></li>
        ${canViewAdminPages ? '<li><a href="manage-admin.html">Admins & Staff</a></li>' : ''}
        ${canViewAdminPages ? '<li><a href="sales-report.html">Reports</a></li>' : ''}
        <li><a href="profile.html">Profile</a></li>
        ${authActionLink}
    `;

    window.renderCategoryChrome({
        homeHref: 'admin-dashboard.html',
        navItemsHtml,
        showCartFloat: false,
        defaultActiveFile: 'admin-dashboard.html'
    });
};

window.initAdminPage = async () => {
    await syncAuthFromServer();
    if (getEffectiveAdminRole() === 'customer') {
        window.location.href = '../Customer/dashboard.html';
        return;
    }
    renderAdminNav();
    await fetchStoreData({ fetchCart: false });
    renderAdminNav();
};

let adminDashboardPollTimer = null;

// --- ADMIN DASHBOARD & LOW STOCK ALERT ---
window.initAdminDashboard = () => {
    const today = new Date();
    let rev = 0;
    let activeCount = 0;

    localOrders.forEach(o => {
        const d = window.parseSqlDate(o.date);
        const status = (o.status || '').toLowerCase();
        if (status !== 'cancelled' && !isNaN(d.getTime()) && d.toDateString() === today.toDateString()) {
            rev += o.total;
        }
        if (o.status !== 'Delivered' && o.status !== 'Cancelled') activeCount++;
    });

    if (document.getElementById('admin-total-sales')) document.getElementById('admin-total-sales').innerText = `RM${rev.toFixed(2)}`;
    if (document.getElementById('admin-total-orders')) document.getElementById('admin-total-orders').innerText = activeCount;
    window.renderAdminLowStock();
    window.renderAdminInquiries();

    if (!adminDashboardPollTimer && document.getElementById('admin-inquiries-tbody')) {
        adminDashboardPollTimer = setInterval(async () => {
            if (!sessionStorage.getItem('loggedInUserId')) return;
            await fetchStoreData({ fetchCart: false });
            renderAdminNav();
            window.initAdminDashboard();
        }, 10000);
    }
};

window.renderAdminInquiries = () => {
    const tbody = document.getElementById('admin-inquiries-tbody');
    if (!tbody) return;
    if (!localInquiries || localInquiries.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center" style="padding: 1.5rem; color: var(--text-muted);">No customer inquiries yet.</td></tr>';
        return;
    }
    tbody.innerHTML = localInquiries.map(inq => {
        const st = inq.status || 'Unsolved';
        const badgeCls = st === 'Ended' ? 'badge-success' : (st === 'Replying' ? 'badge-cat' : 'badge-warning');
        const isEnded = st === 'Ended';
        return `<tr>
            <td><strong>${escapeHtml(inq.name)}</strong><br><small style="color: var(--text-muted);">${escapeHtml(inq.email)}</small></td>
            <td style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(formatOrderDate(inq.created_at))}</td>
            <td><span class="badge ${badgeCls}">${escapeHtml(st)}</span></td>
            <td>
                <div style="display:flex; gap:0.4rem; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="btn ${isEnded ? 'btn-reply-disabled' : ''}" style="padding:0.28rem 0.65rem; font-size:0.78rem;" ${isEnded ? 'disabled title="Chat has ended"' : `onclick="window.openAdminChatModal('${inq.id}')"`}>💬 Reply</button>
                    <button type="button" class="btn btn-danger" style="padding:0.28rem 0.55rem; font-size:0.78rem;" onclick="window.deleteInquiry('${inq.id}')">Del</button>
                </div>
            </td>
        </tr>`;
    }).join('');
};

let adminChatPollTimer = null;
let activeAdminChatInquiryId = null;

const renderAdminChatMessages = (inquiry, messages) => {
    const body = document.getElementById('admin-chat-messages');
    const badge = document.getElementById('admin-chat-status-badge');
    const input = document.getElementById('admin-chat-input');
    const sendBtn = document.getElementById('admin-chat-send-btn');
    if (!body) return;

    const st = inquiry?.status || 'Unsolved';
    if (badge) {
        badge.textContent = st;
        badge.className = `badge ${st === 'Ended' ? 'badge-success' : (st === 'Replying' ? 'badge-cat' : 'badge-warning')}`;
    }

    if (!messages || messages.length === 0) {
        body.innerHTML = '<div style="text-align:center; color:var(--text-muted); padding:2rem 0.5rem;">No messages yet.</div>';
    } else {
        body.innerHTML = messages.map(m => {
            const isStaff = (m.sender_type || m.sender_role) === 'staff';
            return `
                <div class="chat-bubble ${isStaff ? 'chat-bubble-staff' : 'chat-bubble-customer'}">
                    <div class="chat-bubble-meta">${escapeHtml(m.sender_name || (isStaff ? 'Staff' : 'Customer'))}</div>
                    <div>${escapeHtml(m.message)}</div>
                </div>
            `;
        }).join('');
        body.scrollTop = body.scrollHeight;
    }

    const isEnded = st === 'Ended';
    if (input) {
        input.disabled = isEnded;
        input.placeholder = isEnded ? 'Chat has ended.' : 'Write a reply to the customer...';
    }
    if (sendBtn) sendBtn.disabled = isEnded;
};

window.refreshAdminChatMessages = async () => {
    if (!activeAdminChatInquiryId) return;
    const res = await apiCall('getInquiryMessages', { inquiry_id: activeAdminChatInquiryId });
    if (res.success) {
        renderAdminChatMessages(res.inquiry, res.messages || []);
        const idx = localInquiries.findIndex(x => String(x.id) === String(activeAdminChatInquiryId));
        if (idx !== -1 && res.inquiry && localInquiries[idx].status !== res.inquiry.status) {
            localInquiries[idx].status = res.inquiry.status;
            window.renderAdminInquiries();
        }
    }
};

window.openAdminChatModal = async (inqId) => {
    const inq = localInquiries.find(x => String(x.id) === String(inqId));
    if (!inq || inq.status === 'Ended') return;
    activeAdminChatInquiryId = String(inqId);

    const titleEl = document.getElementById('admin-chat-title');
    const subEl = document.getElementById('admin-chat-subtitle');
    if (titleEl) titleEl.textContent = `Chat with ${inq.name}`;
    if (subEl) subEl.textContent = inq.email || '';

    const localMsgs = localInquiryMessages.filter(m => String(m.inquiry_id) === String(inqId));
    renderAdminChatMessages(inq, localMsgs);
    document.getElementById('admin-chat-modal').style.display = 'flex';
    await window.refreshAdminChatMessages();

    if (adminChatPollTimer) clearInterval(adminChatPollTimer);
    adminChatPollTimer = setInterval(() => {
        if (document.getElementById('admin-chat-modal')?.style.display === 'flex') {
            window.refreshAdminChatMessages();
        }
    }, 4000);
};

window.closeAdminChatModal = () => {
    const modal = document.getElementById('admin-chat-modal');
    if (modal) modal.style.display = 'none';
    activeAdminChatInquiryId = null;
    if (adminChatPollTimer) { clearInterval(adminChatPollTimer); adminChatPollTimer = null; }
};

window.sendAdminChatReply = async (e) => {
    e.preventDefault();
    const input = document.getElementById('admin-chat-input');
    const msg = input?.value.trim() || '';
    if (!msg || !activeAdminChatInquiryId) return;
    input.value = '';
    const res = await apiCall('sendInquiryReply', { inquiry_id: activeAdminChatInquiryId, message: msg });
    if (res.success) {
        await fetchStoreData({ fetchCart: false });
        window.renderAdminInquiries();
        await window.refreshAdminChatMessages();
    } else {
        window.showToast(res.error || 'Failed to send reply.', 'error');
    }
};

window.updateInquiryStatus = async (id, status) => {
    const res = await apiCall('updateInquiryStatus', { id, status });
    if (res.success) {
        window.showToast(`Inquiry #${id} marked "${status}".`);
        await fetchStoreData({ fetchCart: false });
        window.renderAdminInquiries();
    } else {
        window.showToast(res.error || 'Failed to update inquiry status.', 'error');
        window.renderAdminInquiries();
    }
};

window.deleteInquiry = async (id) => {
    if (!confirm(`Delete inquiry #${id}?`)) return;
    const res = await apiCall('deleteInquiry', { id });
    if (res.success) {
        window.showToast('Inquiry deleted.');
        await fetchStoreData({ fetchCart: false });
        window.renderAdminInquiries();
    } else {
        window.showToast(res.error || 'Failed to delete inquiry.', 'error');
    }
};

window.renderAdminLowStock = () => {
    const tbody = document.getElementById('admin-low-stock-tbody');
    if (!tbody) return;
    const lowStock = localProducts.filter(p => (parseInt(p.stock, 10) || 0) <= 5);

    if (lowStock.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 1.5rem; color: #059669; font-weight: 600;">✅ All pet toy products are well stocked (> 5 units left).</td></tr>';
        return;
    }

    tbody.innerHTML = lowStock.map(p => {
        const cat = localCategories.find(c => String(c.id) === String(p.category_id));
        const badge = p.stock <= 0
            ? '<span class="badge badge-danger">Out of Stock</span>'
            : '<span class="badge badge-warning">Low Stock</span>';
        return `
            <tr>
                <td><strong>${escapeHtml(p.name)}</strong></td>
                <td>${escapeHtml(cat ? cat.name : 'Uncategorized')}</td>
                <td style="font-weight: 800; color: ${p.stock <= 0 ? '#dc2626' : '#d97706'};">${p.stock}</td>
                <td>RM${p.price.toFixed(2)}</td>
                <td>${badge}</td>
                <td><a href="manage-product.html" class="btn btn-outline" style="padding: 0.25rem 0.65rem; font-size: 0.82rem;">Restock</a></td>
            </tr>`;
    }).join('');
};

// --- USERS & ADMINS MANAGEMENT ---
window.renderAdminUsers = () => {
    const adminTbody = document.getElementById('admin-admins-tbody');
    const custTbody = document.getElementById('admin-customers-tbody');
    if (!adminTbody && !custTbody) return;

    const isAdminUser = getEffectiveAdminRole() === 'admin';
    const addBtn = document.getElementById('add-admin-open-btn');
    if (addBtn) addBtn.style.display = isAdminUser ? 'inline-flex' : 'none';

    const currentUserId = String(sessionStorage.getItem('loggedInUserId') || '');
    const currentAccountType = (sessionStorage.getItem('accountType') || 'admsta').toLowerCase();

    const renderList = (list, tbody, showActions = true) => {
        if (!tbody) return;
        const colCount = showActions ? 4 : 3;
        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${colCount}" class="text-center">No accounts found.</td></tr>`;
            return;
        }
        tbody.innerHTML = list.map(u => {
            const userRole = (u.role || '').toLowerCase();
            const acctType = u.account_type || (['admin', 'staff'].includes(userRole) ? 'admsta' : 'users');
            const isSelf = currentUserId !== '' && currentUserId !== 'null'
                && String(u.id) === currentUserId
                && acctType === currentAccountType;
            let roleControl = '';
            let actionControl = '';

            if (isAdminUser && acctType === 'admsta') {
                roleControl = `
                    <select onchange="window.updateUserRole('${u.id}', '${acctType}', this.value)" style="padding: 0.2rem; font-weight: 500;" ${isSelf ? 'disabled title="You cannot change your own active admin role"' : ''}>
                        <option value="staff" ${userRole === 'staff' ? 'selected' : ''}>Staff</option>
                        <option value="admin" ${userRole === 'admin' ? 'selected' : ''}>Admin</option>
                    </select>`;
                actionControl = isSelf
                    ? '<span style="color: var(--text-muted); font-size: 0.85rem; font-weight: 600;">Active Session</span>'
                    : `<button class="btn btn-danger" style="padding: 0.2rem 0.5rem;" onclick="window.deleteUser('${u.id}', '${acctType}')">Del</button>`;
            } else {
                const badgeClass = userRole === 'admin' ? 'badge-danger' : (userRole === 'staff' ? 'badge-warning' : 'badge-success');
                roleControl = `<span class="badge ${badgeClass}">${escapeHtml(u.role || 'Customer')}</span>`;
                actionControl = '<span style="color: var(--text-muted); font-size: 0.85rem;">View Only</span>';
            }

            return `<tr>
                <td>${escapeHtml(u.firstName)} ${escapeHtml(u.lastName)}${isSelf ? ' <span class="badge badge-cat">You</span>' : ''}</td>
                <td>${escapeHtml(u.email)}</td>
                <td>${roleControl}</td>
                ${showActions ? `<td>${actionControl}</td>` : ''}
            </tr>`;
        }).join('');
    };

    renderList(localAdmsta, adminTbody, true);
    renderList(localUsers, custTbody, false);
};

window.openAddAdminModal = () => {
    if (getEffectiveAdminRole() !== 'admin') {
        return window.showToast('Only administrators can create Admin / Staff accounts.', 'error');
    }
    const passEl = document.getElementById('add-admin-pass');
    const toggleEl = document.getElementById('add-admin-pass-toggle');
    if (passEl) passEl.type = 'password';
    if (toggleEl) toggleEl.textContent = 'Show';
    const modal = document.getElementById('add-admin-modal');
    if (modal) modal.style.display = 'flex';
};

window.toggleAddAdminPass = () => {
    const passEl = document.getElementById('add-admin-pass');
    const toggleEl = document.getElementById('add-admin-pass-toggle');
    if (!passEl || !toggleEl) return;
    const isHidden = passEl.type === 'password';
    passEl.type = isHidden ? 'text' : 'password';
    toggleEl.textContent = isHidden ? 'Hide' : 'Show';
};

let isAddingAdminStaff = false;

window.adminAddAdminStaff = async (e) => {
    e.preventDefault();
    if (isAddingAdminStaff) return;
    const firstName = document.getElementById('add-admin-fname')?.value.trim() || '';
    const lastName = document.getElementById('add-admin-lname')?.value.trim() || '';
    const email = document.getElementById('add-admin-email')?.value.trim().toLowerCase() || '';
    const role = document.getElementById('add-admin-role')?.value || 'staff';
    const password = document.getElementById('add-admin-pass')?.value || '';

    if (!firstName || !email) return window.showToast('First Name and Email are required.', 'error');
    if (password.length < 6) return window.showToast('Password must be at least 6 characters.', 'error');

    const submitBtn = e.target?.querySelector('button[type="submit"]');
    const origText = submitBtn ? submitBtn.textContent : '';
    isAddingAdminStaff = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Creating...'; }

    try {
        const res = await apiCall('addAdminStaff', {
            account: { firstName, lastName, email, role, password }
        });
        if (res?.success) {
            document.getElementById('add-admin-modal').style.display = 'none';
            e.target.reset();
            window.showToast(`${role === 'admin' ? 'Admin' : 'Staff'} account created in admsta table!`);
            await fetchStoreData({ fetchCart: false });
            window.renderAdminUsers();
        } else {
            window.showToast(res?.error || 'Failed to create account.', 'error');
        }
    } finally {
        isAddingAdminStaff = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
    }
};

window.updateUserRole = async (id, accountType, role) => {
    const sourceList = accountType === 'admsta' ? localAdmsta : localUsers;
    const u = sourceList.find(x => String(x.id) === String(id));
    if (!u) return;
    const currentAdmins = localAdmsta.filter(x => (x.role || '').toLowerCase() === 'admin');
    if ((u.role || '').toLowerCase() === 'admin' && role !== 'admin' && currentAdmins.length <= 1) {
        window.renderAdminUsers();
        return window.showToast('Cannot demote the last admin account.', 'error');
    }
    const res = await apiCall('updateUserRole', { id: String(id), account_type: accountType, role });
    if (res.success) {
        window.showToast('Role updated successfully.');
        await fetchStoreData({ fetchCart: false });
        window.renderAdminUsers();
    } else {
        window.showToast(res.error || 'Failed to update role.', 'error');
        window.renderAdminUsers();
    }
};

// Only Admin/Staff (`admsta`) accounts can be deleted; customer accounts are view-only
window.deleteUser = async (id, accountType) => {
    if (accountType !== 'admsta') {
        return window.showToast('Customer accounts are view-only and cannot be deleted.', 'error');
    }
    const target = localAdmsta.find(x => String(x.id) === String(id));
    if (!target) return;
    const currentAccountType = (sessionStorage.getItem('accountType') || 'admsta').toLowerCase();
    if (String(target.id) === String(sessionStorage.getItem('loggedInUserId')) && accountType === currentAccountType) {
        return window.showToast('Cannot delete your own logged-in admin account.', 'error');
    }
    const currentAdmins = localAdmsta.filter(x => (x.role || '').toLowerCase() === 'admin');
    if ((target.role || '').toLowerCase() === 'admin' && currentAdmins.length <= 1) {
        return window.showToast('Cannot delete the last admin account.', 'error');
    }
    if (!confirm('Are you sure you want to delete this account?')) return;
    const res = await apiCall('deleteUser', { id: String(id), account_type: accountType });
    if (res.success) {
        window.showToast('Account deleted.', 'error');
        await fetchStoreData({ fetchCart: false });
        window.renderAdminUsers();
    } else {
        window.showToast(res.error || 'Failed to delete account.', 'error');
    }
};

// --- CATEGORIES MANAGEMENT ---
window.renderAdminCategories = () => {
    const tbody = document.getElementById('admin-category-tbody');
    if (!tbody) return;
    tbody.innerHTML = localCategories.map(c => `
        <tr>
            <td>${escapeHtml(c.name)}</td>
            <td>${localProducts.filter(p => String(p.category_id) === String(c.id)).length}</td>
            <td><button class="btn btn-danger" onclick="window.deleteCategory('${c.id}')">Del</button></td>
        </tr>`).join('');
};

let isAddingCategory = false;

window.adminAddCategory = async (e) => {
    e.preventDefault();
    if (isAddingCategory) return;
    const name = document.getElementById('new-cat-name').value.trim();
    if (!name) return window.showToast('Category name is required.', 'error');
    if (localCategories.find(c => c.name.toLowerCase() === name.toLowerCase())) {
        return window.showToast('Category already exists!', 'error');
    }
    const submitBtn = e.target?.querySelector('button[type="submit"]');
    const origText = submitBtn ? submitBtn.textContent : '';
    isAddingCategory = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Adding...'; }
    try {
        const res = await apiCall('addCategory', { name });
        if (res.success) {
            document.getElementById('new-cat-name').value = '';
            window.showToast('Category added successfully.');
            await fetchStoreData({ fetchCart: false });
            window.renderAdminCategories();
        } else {
            window.showToast(res.error || 'Failed to add category.', 'error');
        }
    } finally {
        isAddingCategory = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
    }
};

window.deleteCategory = async (id) => {
    if (!confirm('Are you sure you want to delete this category?')) return;
    const res = await apiCall('deleteCategory', { id: String(id) });
    if (res.success) {
        window.showToast('Category deleted.', 'error');
        await fetchStoreData({ fetchCart: false });
        window.renderAdminCategories();
    } else {
        window.showToast(res.error || 'Failed to delete category.', 'error');
    }
};

// --- PRODUCTS MANAGEMENT ---
let pendingProductImage = { edit: null, add: null };

const validateProductFields = (price, stock) => {
    if (isNaN(price) || price < 0) return 'Price must be a non-negative number.';
    if (isNaN(stock) || stock < 0 || !Number.isInteger(stock)) return 'Stock must be a non-negative whole number.';
    return null;
};

// Compress & resize uploaded/pasted image (WebP for transparency, JPEG fallback) to stay under MySQL 1MB packet limit
const processProductImageFile = (file, mode, fileInputEl = null) => {
    const statusEl = document.getElementById(`${mode}-prod-file-status`);
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
        window.showToast('Please select a valid image file (PNG, JPG, WebP, GIF).', 'error');
        if (fileInputEl) fileInputEl.value = '';
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        window.showToast('Selected image exceeds 10MB limit.', 'error');
        if (fileInputEl) fileInputEl.value = '';
        if (statusEl) statusEl.textContent = '';
        return;
    }
    pendingProductImage[mode] = { loading: true, data: null, filename: file.name || 'pasted-image' };
    if (statusEl) {
        statusEl.textContent = 'Processing image...';
        statusEl.style.color = 'var(--text-muted)';
    }
    const reader = new FileReader();
    reader.onload = (e) => {
        const rawData = e.target.result;
        const img = new Image();
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                const maxDim = 700;
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width > height) { height = Math.round((height * maxDim) / width); width = maxDim; }
                    else { width = Math.round((width * maxDim) / height); height = maxDim; }
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');

                const mayHaveAlpha = /image\/(png|webp|gif)/i.test(file.type);
                let outMime = mayHaveAlpha ? 'image/webp' : 'image/jpeg';
                if (!mayHaveAlpha) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, width, height);
                }
                ctx.drawImage(img, 0, 0, width, height);

                let compressedData = canvas.toDataURL(outMime, 0.84);
                // Fallback to JPEG with white background if browser doesn't support WebP encoding
                if (outMime === 'image/webp' && !compressedData.startsWith('data:image/webp')) {
                    outMime = 'image/jpeg';
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, width, height);
                    ctx.drawImage(img, 0, 0, width, height);
                    compressedData = canvas.toDataURL(outMime, 0.82);
                }
                for (const q of [0.68, 0.52, 0.38]) {
                    if (compressedData.length <= 550000) break;
                    compressedData = canvas.toDataURL(outMime, q);
                }
                if (compressedData.length > 750000) {
                    pendingProductImage[mode] = null;
                    if (fileInputEl) fileInputEl.value = '';
                    if (statusEl) {
                        statusEl.textContent = 'Image is still too large after compression. Please use a smaller image.';
                        statusEl.style.color = 'var(--danger)';
                    }
                    return window.showToast('Image too large for database sync. Please choose a smaller image.', 'error');
                }
                pendingProductImage[mode] = { loading: false, data: compressedData, filename: file.name || 'image' };
                const previewEl = document.getElementById(`${mode}-prod-preview`);
                if (previewEl) previewEl.src = compressedData;
                const urlInput = document.getElementById(`${mode}-prod-image`);
                if (urlInput && !urlInput.value) urlInput.placeholder = '(Uploaded image ready to sync to MySQL)';
                const kb = Math.round((compressedData.length * 3) / 4 / 1024);
                if (statusEl) {
                    statusEl.textContent = `✅ Ready to save (${kb} KB · ${outMime === 'image/webp' ? 'WebP' : 'JPEG'})`;
                    statusEl.style.color = '#059669';
                }
            } catch (err) {
                if (rawData && rawData.length <= 750000) {
                    pendingProductImage[mode] = { loading: false, data: rawData, filename: file.name || 'image' };
                    const previewEl = document.getElementById(`${mode}-prod-preview`);
                    if (previewEl) previewEl.src = rawData;
                    if (statusEl) {
                        statusEl.textContent = '✅ Ready to save';
                        statusEl.style.color = '#059669';
                    }
                } else {
                    pendingProductImage[mode] = null;
                    if (statusEl) statusEl.textContent = '';
                    window.showToast('Could not process image file.', 'error');
                }
            }
        };
        img.onerror = () => {
            pendingProductImage[mode] = null;
            window.showToast('Unable to decode selected image file.', 'error');
            if (fileInputEl) fileInputEl.value = '';
            if (statusEl) statusEl.textContent = '';
        };
        img.src = rawData;
    };
    reader.onerror = () => {
        pendingProductImage[mode] = null;
        window.showToast('Failed to read selected file.', 'error');
        if (statusEl) statusEl.textContent = '';
    };
    reader.readAsDataURL(file);
};

window.handleProductImageFile = (event, mode) => {
    const file = event.target.files && event.target.files[0];
    if (file) processProductImageFile(file, mode, event.target);
};

window.handleProductDropzoneDrag = (event, mode, isOver) => {
    event.preventDefault();
    event.stopPropagation();
    const dz = document.getElementById(`${mode}-prod-dropzone`);
    if (dz) dz.classList.toggle('drag-over', isOver);
};

window.handleProductDropzoneDrop = (event, mode) => {
    event.preventDefault();
    event.stopPropagation();
    const dz = document.getElementById(`${mode}-prod-dropzone`);
    if (dz) dz.classList.remove('drag-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) processProductImageFile(file, mode, document.getElementById(`${mode}-prod-file`));
};

window.clearProductImage = (mode) => {
    pendingProductImage[mode] = mode === 'edit' ? { cleared: true, data: '' } : null;
    const fileInput = document.getElementById(`${mode}-prod-file`);
    if (fileInput) fileInput.value = '';
    const urlInput = document.getElementById(`${mode}-prod-image`);
    if (urlInput) {
        urlInput.value = '';
        urlInput.placeholder = 'https://images.unsplash.com/...';
    }
    const previewEl = document.getElementById(`${mode}-prod-preview`);
    if (previewEl) previewEl.src = PLACEHOLDER_IMAGE;
    const statusEl = document.getElementById(`${mode}-prod-file-status`);
    if (statusEl) {
        statusEl.textContent = mode === 'edit' ? 'Image cleared (click Update Product to save).' : '';
        statusEl.style.color = 'var(--text-muted)';
    }
};

document.addEventListener('paste', (event) => {
    const addOpen = document.getElementById('add-product-modal')?.style.display === 'flex';
    const editOpen = document.getElementById('edit-product-modal')?.style.display === 'flex';
    const mode = editOpen ? 'edit' : (addOpen ? 'add' : null);
    if (!mode) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
                event.preventDefault();
                processProductImageFile(file, mode, document.getElementById(`${mode}-prod-file`));
                break;
            }
        }
    }
});

window.resetAddProductModalState = () => {
    pendingProductImage.add = null;
    const prev = document.getElementById('add-prod-preview');
    if (prev) prev.src = PLACEHOLDER_IMAGE;
    const fileInput = document.getElementById('add-prod-file');
    if (fileInput) fileInput.value = '';
    const statusEl = document.getElementById('add-prod-file-status');
    if (statusEl) statusEl.textContent = '';
};

window.handleProductImageUrlInput = (mode) => {
    const input = document.getElementById(`${mode}-prod-image`);
    const previewEl = document.getElementById(`${mode}-prod-preview`);
    if (input && previewEl) {
        previewEl.src = resolveImageUrl(input.value.trim());
        pendingProductImage[mode] = null;
        const fileInput = document.getElementById(`${mode}-prod-file`);
        if (fileInput) fileInput.value = '';
    }
};

window.renderAdminProducts = () => {
    const tbody = document.getElementById('admin-products-tbody');
    if (!tbody) return;

    const filterCatDrop = document.getElementById('admin-product-cat-filter');
    if (filterCatDrop && filterCatDrop.options.length <= 1) {
        const prevVal = filterCatDrop.value;
        filterCatDrop.innerHTML = '<option value="">All Categories</option>'
            + localCategories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')
            + '<option value="uncategorized">Uncategorized</option>';
        filterCatDrop.value = prevVal;
    }

    const q = (document.getElementById('admin-product-search')?.value || '').toLowerCase().trim();
    const catFilter = filterCatDrop ? filterCatDrop.value : '';

    const filtered = localProducts.filter(p => {
        const pCat = localCategories.find(c => String(c.id) === String(p.category_id));
        const matchesSearch = !q
            || String(p.name || '').toLowerCase().includes(q)
            || String(p.description || '').toLowerCase().includes(q)
            || String(pCat?.name || '').toLowerCase().includes(q);
        const matchesCat = !catFilter
            || (catFilter === 'uncategorized' ? !pCat : String(p.category_id) === String(catFilter));
        return matchesSearch && matchesCat;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 2rem; color: var(--text-muted);">No pet toys match your search or category filter.</td></tr>';
    } else {
        tbody.innerHTML = filtered.map(p => {
            const pCat = localCategories.find(c => String(c.id) === String(p.category_id));
            const catName = pCat ? pCat.name : 'Uncategorized';
            return `<tr>
                <td style="width: 70px;"><img src="${escapeHtml(resolveImageUrl(p.image))}" alt="${escapeHtml(p.name)}" style="width: 46px; height: 46px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color); display: block;" onerror="window.handleImageError(this)"></td>
                <td><strong>${escapeHtml(p.name)}</strong></td>
                <td>${escapeHtml(catName)}</td>
                <td>RM${p.price.toFixed(2)}</td>
                <td>${p.stock}</td>
                <td>
                    <button class="btn btn-outline" style="padding: 0.2rem 0.5rem; margin-right: 0.5rem;" onclick="window.openEditProductModal('${p.id}')">Edit</button>
                    <button class="btn btn-danger" style="padding: 0.2rem 0.5rem;" onclick="window.deleteProduct('${p.id}')">Del</button>
                </td>
            </tr>`;
        }).join('');
    }
    const catDrop = document.getElementById('add-prod-cat');
    if (catDrop) {
        catDrop.innerHTML = localCategories.length > 0
            ? localCategories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')
            : '<option value="">Uncategorized</option>';
    }
};

window.openEditProductModal = (id) => {
    const p = localProducts.find(x => String(x.id) === String(id));
    if (!p) return;
    document.getElementById('edit-prod-id').value = p.id;
    document.getElementById('edit-prod-name').value = p.name;
    document.getElementById('edit-prod-price').value = p.price;
    document.getElementById('edit-prod-stock').value = p.stock || 0;
    document.getElementById('edit-prod-desc').value = p.description || '';

    pendingProductImage.edit = null;
    if (document.getElementById('edit-prod-file')) document.getElementById('edit-prod-file').value = '';
    if (document.getElementById('edit-prod-file-status')) document.getElementById('edit-prod-file-status').textContent = '';
    const imgInput = document.getElementById('edit-prod-image');
    if (imgInput) {
        if (p.image && p.image.startsWith('data:image')) {
            imgInput.value = '';
            imgInput.placeholder = '(Image stored in MySQL - enter URL or upload file to replace)';
        } else {
            imgInput.value = p.image || '';
            imgInput.placeholder = 'e.g. https://...';
        }
    }
    const previewEl = document.getElementById('edit-prod-preview');
    if (previewEl) previewEl.src = resolveImageUrl(p.image);
    const hasMatchedCat = p.category_id !== null && p.category_id !== undefined && localCategories.some(c => String(c.id) === String(p.category_id));
    document.getElementById('edit-prod-cat').innerHTML =
        localCategories.map(c => `<option value="${c.id}" ${String(c.id) === String(p.category_id) ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('') +
        (!hasMatchedCat ? '<option value="" selected>Uncategorized</option>' : '');
    document.getElementById('edit-product-modal').style.display = 'flex';
};

let isSavingProductEdit = false;

window.saveProductEdit = async (event) => {
    event.preventDefault();
    if (isSavingProductEdit) return;
    if (pendingProductImage.edit?.loading) return window.showToast('Image is still processing, please wait a moment.', 'error');
    const id = String(document.getElementById('edit-prod-id').value);
    const price = parseFloat(document.getElementById('edit-prod-price').value);
    const stock = parseInt(document.getElementById('edit-prod-stock').value, 10);
    const err = validateProductFields(price, stock);
    if (err) return window.showToast(err, 'error');

    let catVal = document.getElementById('edit-prod-cat').value;
    catVal = catVal === '' ? null : (!isNaN(parseInt(catVal, 10)) ? parseInt(catVal, 10) : catVal);

    let finalImageUrl = document.getElementById('edit-prod-image')?.value.trim() || '';
    if (pendingProductImage.edit?.data) {
        finalImageUrl = pendingProductImage.edit.data;
    } else if (pendingProductImage.edit?.cleared && !finalImageUrl) {
        finalImageUrl = '';
    } else if (!finalImageUrl) {
        finalImageUrl = localProducts.find(x => String(x.id) === id)?.image || '';
    }

    const submitBtn = event.target?.querySelector('button[type="submit"]');
    const origText = submitBtn ? submitBtn.textContent : '';
    isSavingProductEdit = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving...'; }

    try {
        const res = await apiCall('updateProduct', {
            product: {
                id,
                name: document.getElementById('edit-prod-name').value.trim(),
                price,
                stock,
                category_id: catVal,
                desc: document.getElementById('edit-prod-desc').value.trim(),
                image: finalImageUrl
            }
        });
        if (res?.success) {
            window.showToast('Product updated in MySQL!');
            pendingProductImage.edit = null;
            document.getElementById('edit-product-modal').style.display = 'none';
            await fetchStoreData({ fetchCart: false });
            window.renderAdminProducts();
        } else {
            window.showToast(res.error || 'Failed to update product.', 'error');
        }
    } finally {
        isSavingProductEdit = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
    }
};

let isAddingProduct = false;

window.adminAddProduct = async (e) => {
    e.preventDefault();
    if (isAddingProduct) return;
    if (pendingProductImage.add?.loading) return window.showToast('Image is still processing, please wait a moment.', 'error');
    const price = parseFloat(document.getElementById('add-prod-price').value);
    const stock = parseInt(document.getElementById('add-prod-stock').value, 10);
    const err = validateProductFields(price, stock);
    if (err) return window.showToast(err, 'error');

    let catVal = document.getElementById('add-prod-cat').value;
    catVal = catVal === '' ? null : (!isNaN(parseInt(catVal, 10)) ? parseInt(catVal, 10) : catVal);

    let finalImageUrl = document.getElementById('add-prod-image')?.value.trim() || '';
    if (pendingProductImage.add?.data) finalImageUrl = pendingProductImage.add.data;

    const submitBtn = e.target?.querySelector('button[type="submit"]');
    const origText = submitBtn ? submitBtn.textContent : '';
    isAddingProduct = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Adding...'; }

    try {
        const res = await apiCall('addProduct', {
            product: {
                name: document.getElementById('add-prod-name').value.trim(),
                price,
                stock,
                category_id: catVal,
                desc: document.getElementById('add-prod-desc').value.trim(),
                image: finalImageUrl
            }
        });
        if (res?.success) {
            document.getElementById('add-product-modal').style.display = 'none';
            e.target.reset();
            window.resetAddProductModalState();
            window.showToast('Product added to MySQL successfully.');
            await fetchStoreData({ fetchCart: false });
            window.renderAdminProducts();
        } else {
            window.showToast(res.error || 'Failed to add product.', 'error');
        }
    } finally {
        isAddingProduct = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
    }
};

window.deleteProduct = async (id) => {
    if (!confirm('Are you sure you want to delete this product?')) return;
    const res = await apiCall('deleteProduct', { id: String(id) });
    if (res.success) {
        window.showToast('Product deleted.', 'error');
        await fetchStoreData({ fetchCart: false });
        window.renderAdminProducts();
    } else {
        window.showToast(res.error || 'Failed to delete product.', 'error');
    }
};

// --- ORDERS & DELIVERY DISPATCH ---
let currentOrderFilter = '';

window.filterOrdersByStatus = (status) => {
    currentOrderFilter = status;
    document.querySelectorAll('#order-status-filter-tabs .order-tab-btn').forEach(btn => {
        const btnStatus = (btn.dataset.status ?? '').toLowerCase();
        btn.classList.toggle('active', btnStatus === String(status || '').toLowerCase());
    });
    window.renderAdminOrders();
};

window.renderAdminOrders = () => {
    const tbody = document.getElementById('admin-orders-tbody');
    if (!tbody) return;
    const q = (document.getElementById('order-search-input')?.value || '').toLowerCase().trim();

    let filtered = localOrders;
    if (currentOrderFilter) {
        filtered = filtered.filter(o => (o.status || '').toLowerCase() === currentOrderFilter.toLowerCase());
    }
    if (q) {
        filtered = filtered.filter(o => {
            const user = localUsers.find(u => String(u.id) === String(o.user_id));
            const email = (user?.email || '').toLowerCase();
            const name = (o.shipping_name || (user ? `${user.firstName} ${user.lastName}` : o.paymentName || '')).toLowerCase();
            return String(o.id).toLowerCase().includes(q) || email.includes(q) || name.includes(q) || String(o.tracking_number || '').toLowerCase().includes(q);
        });
    }

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding: 2rem; color: var(--text-muted);">No orders match the selected filter/search.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(o => {
        const user = localUsers.find(u => String(u.id) === String(o.user_id));
        const emailLabel = user ? user.email : `User #${o.user_id}`;
        const nameLabel = o.shipping_name || (user ? `${user.firstName} ${user.lastName}` : (o.paymentName || 'Customer'));
        const phoneLabel = o.shipping_phone || (user ? user.phone : '');
        const dest = (o.shipping_city && o.shipping_state) ? `${o.shipping_city}, ${o.shipping_state}` : 'Malaysia';
        const courier = o.courier || 'J&T Express';
        const trackNo = o.tracking_number || `JT-MY-${String(o.id).padStart(8, '0')}`;

        let statusBadge = 'badge-cat';
        if (o.status === 'Processing') statusBadge = 'badge-warning';
        else if (o.status === 'Delivered') statusBadge = 'badge-success';
        else if (o.status === 'Cancelled') statusBadge = 'badge-danger';

        let quickAction = '';
        if (o.status === 'Processing') {
            quickAction = `<button type="button" class="btn btn-outline" style="padding: 0.25rem 0.5rem; font-size: 0.8rem;" onclick="window.openOrderItemsModal('${o.id}')">🚚 Dispatch</button>`;
        } else if (o.status === 'Shipped') {
            quickAction = `<button type="button" class="btn" style="padding: 0.25rem 0.5rem; font-size: 0.8rem;" onclick="window.updateOrderStatus('${o.id}', 'Delivered')">✅ Delivered</button>`;
        }

        const items = Array.isArray(o.items) ? o.items : [];
        const totalUnits = items.reduce((sum, it) => sum + (parseInt(it.quantity, 10) || 1), 0);
        let itemsSummaryHtml = items.length > 0
            ? items.slice(0, 2).map(it => `<div style="font-size: 0.82rem; color: var(--secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 165px;">• <strong>${it.quantity}×</strong> ${escapeHtml(it.name || 'Item #' + it.id)}</div>`).join('')
              + (items.length > 2 ? `<small style="color:var(--text-muted); font-size:0.76rem;">+ ${items.length - 2} more toy${items.length - 2 > 1 ? 's' : ''}</small>` : '')
            : '<span style="color:var(--text-muted); font-size:0.82rem;">Standard Pet Toy Package</span>';

        return `<tr>
            <td><strong>#${escapeHtml(o.id)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(formatOrderDate(o.date))}</small><br><code style="font-size:0.72rem; color:#0284c7; font-weight:700;">${escapeHtml(trackNo)}</code></td>
            <td><strong>${escapeHtml(nameLabel)}</strong><br><small style="color: var(--text-muted);">${escapeHtml(emailLabel)}</small>${phoneLabel ? `<br><small style="color: #64748b;">📞 ${escapeHtml(phoneLabel)}</small>` : ''}</td>
            <td>🚚 <strong>${escapeHtml(courier)}</strong><br><small style="color: var(--text-muted);">📍 ${escapeHtml(dest)}</small></td>
            <td><div style="font-weight: 800; color: var(--primary); font-size: 1rem; margin-bottom: 0.25rem;">RM${o.total.toFixed(2)}</div>${itemsSummaryHtml}<button type="button" class="btn btn-outline" style="padding: 0.2rem 0.5rem; font-size: 0.76rem; margin-top: 0.35rem;" onclick="window.openOrderItemsModal('${o.id}')">📦 Dispatch (${totalUnits})</button></td>
            <td><span class="badge ${statusBadge}">${escapeHtml(o.status || 'Processing')}</span></td>
            <td><div style="display: flex; gap: 0.3rem; align-items: center; flex-wrap: wrap;">${quickAction}<select onchange="window.updateOrderStatus('${o.id}', this.value)" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; font-weight: 600; width: auto;"><option value="Processing" ${o.status === 'Processing' ? 'selected' : ''}>Processing</option><option value="Shipped" ${o.status === 'Shipped' ? 'selected' : ''}>Shipped</option><option value="Delivered" ${o.status === 'Delivered' ? 'selected' : ''}>Delivered</option><option value="Cancelled" ${o.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option></select><button class="btn btn-danger" style="padding: 0.25rem 0.5rem; font-size: 0.78rem;" onclick="window.deleteOrder('${o.id}')">Del</button></div></td>
        </tr>`;
    }).join('');
};

window.updateOrderStatus = async (orderId, newStatus, trackingNo = null, courier = null) => {
    const o = localOrders.find(ord => String(ord.id) === String(orderId));
    if (!o) {
        window.showToast('Order not found.', 'error');
        return false;
    }

    const track = trackingNo !== null ? trackingNo : (o.tracking_number || `JT-MY-${String(o.id).padStart(8, '0')}`);
    const cour = courier !== null ? courier : (o.courier || 'J&T Express');

    const res = await apiCall('updateOrderStatus', { id: orderId, status: newStatus, tracking_number: track, courier: cour });
    if (res.success) {
        o.status = newStatus;
        o.tracking_number = track;
        o.courier = cour;
        if (res.stockAdjusted) {
            await fetchStoreData({ fetchCart: false });
        }
        window.showToast(`Order #${orderId} updated to "${newStatus}"!${res.stockAdjusted ? ' Stock synchronized.' : ' 🚚'}`);
        window.renderAdminOrders();
        return true;
    } else {
        window.showToast(res.error || 'Failed to update order status.', 'error');
        window.renderAdminOrders();
        return false;
    }
};

window.saveOrderDispatch = async (orderId, targetStatus = 'Shipped') => {
    const trackingInput = document.getElementById('modal-tracking-input');
    const courierSelect = document.getElementById('modal-courier-select');
    const trackVal = trackingInput ? trackingInput.value.trim() : null;
    const courierVal = courierSelect ? courierSelect.value : null;
    if (targetStatus === 'Shipped' && trackVal !== null && !trackVal) {
        return window.showToast('Please enter a valid tracking number before dispatching.', 'error');
    }
    const ok = await window.updateOrderStatus(orderId, targetStatus, trackVal, courierVal);
    if (ok) {
        const modal = document.getElementById('order-details-modal');
        if (modal) modal.style.display = 'none';
    }
};

window.deleteOrder = async (orderId) => {
    if (!confirm(`Are you sure you want to permanently delete Order #${orderId}?`)) return;
    const res = await apiCall('deleteOrder', { id: orderId });
    if (res.success) {
        await fetchStoreData({ fetchCart: false });
        window.showToast(`Order #${orderId} deleted.`);
        window.renderAdminOrders();
    } else {
        window.showToast(res.error || 'Failed to delete order.', 'error');
    }
};

window.openOrderItemsModal = (orderId) => {
    const o = localOrders.find(ord => String(ord.id) === String(orderId));
    if (!o) return window.showToast('Order not found.', 'error');
    const user = localUsers.find(u => String(u.id) === String(o.user_id));
    const customerName = o.shipping_name || (user ? `${user.firstName} ${user.lastName}` : (o.paymentName || 'Valued Customer'));
    const phone = o.shipping_phone || (user ? user.phone : 'N/A');
    const fullAddress = o.shipping_address ? `${o.shipping_address}, ${o.shipping_postcode || ''} ${o.shipping_city || ''}, ${o.shipping_state || ''}` : 'Melaka, Malaysia';

    const modal = document.getElementById('order-details-modal');
    const body = document.getElementById('order-details-body');
    if (!modal || !body) return;

    const items = Array.isArray(o.items) ? o.items : [];
    const itemsTableRows = items.length === 0
        ? '<tr><td colspan="5" class="text-center">No specific items found for this order.</td></tr>'
        : items.map((it, idx) => {
            const prod = localProducts.find(p => String(p.id) === String(it.id));
            const imgSrc = resolveImageUrl(prod?.image || it.image || '');
            const unitPrice = parseFloat(it.price) || 0;
            const qty = parseInt(it.quantity, 10) || 1;
            return `<tr><td style="text-align: center; width: 45px;"><input type="checkbox" id="pack-chk-${o.id}-${idx}" style="transform: scale(1.2); cursor: pointer;"></td><td><div style="display: flex; align-items: center; gap: 0.75rem;"><img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(it.name)}" style="width: 44px; height: 44px; border-radius: 6px; object-fit: cover;" onerror="window.handleImageError(this)"><div><strong>${escapeHtml(it.name || 'Toy #' + it.id)}</strong>${prod ? `<div style="font-size: 0.78rem; color: var(--text-muted);">Stock: ${prod.stock}</div>` : ''}</div></div></td><td style="text-align: center; font-weight: 800;">${qty}</td><td>RM${unitPrice.toFixed(2)}</td><td style="font-weight: 700; color: var(--primary);">RM${(unitPrice * qty).toFixed(2)}</td></tr>`;
        }).join('');

    const currentCourier = o.courier || 'J&T Express';
    const currentTrack = o.tracking_number || `JT-MY-${String(o.id).padStart(8, '0')}`;

    body.innerHTML = `
        <div style="background: var(--bg-light); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 1rem 1.25rem; margin-bottom: 1.25rem;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.5rem;">
                <div><span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 700;">ORDER ID</span><h4 style="margin: 0.1rem 0 0.35rem;">#${escapeHtml(o.id)}</h4><span style="font-size: 0.88rem;">Recipient: <strong>${escapeHtml(customerName)}</strong> (${escapeHtml(phone)})</span></div>
                <span class="badge ${o.status === 'Shipped' ? 'badge-cat' : (o.status === 'Delivered' ? 'badge-success' : 'badge-warning')}">${escapeHtml(o.status || 'Processing')}</span>
            </div>
            <div style="margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border-color); font-size: 0.85rem;">📍 <strong>Shipping Address:</strong> ${escapeHtml(fullAddress)}</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid var(--border-color);">
                <div><label style="font-size: 0.8rem;">Courier Partner</label><select id="modal-courier-select" style="padding: 0.35rem 0.5rem; font-size: 0.85rem;"><option value="J&T Express" ${currentCourier === 'J&T Express' ? 'selected' : ''}>J&T Express</option><option value="Pos Laju" ${currentCourier === 'Pos Laju' ? 'selected' : ''}>Pos Laju</option><option value="DHL eCommerce" ${currentCourier === 'DHL eCommerce' ? 'selected' : ''}>DHL eCommerce</option><option value="Ninja Van" ${currentCourier === 'Ninja Van' ? 'selected' : ''}>Ninja Van</option></select></div>
                <div><label style="font-size: 0.8rem;">Tracking Number</label><input type="text" id="modal-tracking-input" value="${escapeHtml(currentTrack)}" style="padding: 0.35rem 0.5rem; font-size: 0.85rem; font-family: monospace; font-weight: 700;"></div>
            </div>
        </div>
        <div class="table-responsive" style="max-height: 230px; overflow-y: auto; margin-bottom: 1rem;"><table style="min-width: 100%;"><thead><tr><th style="width:45px;text-align:center;">Pack</th><th>Item</th><th style="text-align:center;">Qty</th><th>Price</th><th>Subtotal</th></tr></thead><tbody>${itemsTableRows}</tbody></table></div>
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;">
            <div><strong>Total Amount: <span style="color: var(--primary);">RM${o.total.toFixed(2)}</span></strong><div style="font-size: 0.8rem; color: var(--text-muted);">${o.shipping_fee === 0 ? '🎉 Free Nationwide Shipping' : `Delivery Fee: RM${(parseFloat(o.shipping_fee) || 6.50).toFixed(2)}`}</div></div>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                <button type="button" class="btn btn-outline" style="padding: 0.4rem 0.85rem; font-size: 0.85rem;" onclick="window.printReceipt('${o.id}')">🖨️ Packing Slip</button>
                <button type="button" class="btn" style="padding: 0.4rem 0.85rem; font-size: 0.85rem;" onclick="window.saveOrderDispatch('${o.id}', 'Shipped')">🚚 Save & Dispatch</button>
                ${o.status === 'Shipped' ? `<button type="button" class="btn" style="padding: 0.4rem 0.85rem; font-size: 0.85rem;" onclick="window.saveOrderDispatch('${o.id}', 'Delivered')">✅ Mark Delivered</button>` : ''}
            </div>
        </div>
    `;
    modal.style.display = 'flex';
};

window.printReceipt = (orderId) => {
    const o = localOrders.find(ord => String(ord.id) === String(orderId));
    if (!o) return window.showToast('Order not found.', 'error');
    const user = localUsers.find(u => String(u.id) === String(o.user_id));
    const customerName = o.shipping_name || (user ? `${user.firstName} ${user.lastName}` : (o.paymentName || 'Valued Customer'));
    const phone = o.shipping_phone || (user ? user.phone : 'N/A');
    const fullAddress = o.shipping_address ? `${o.shipping_address}, ${o.shipping_postcode || ''} ${o.shipping_city || ''}, ${o.shipping_state || ''}` : 'Melaka, Malaysia';
    const courier = o.courier || 'J&T Express';
    const trackNo = o.tracking_number || `JT-MY-${String(o.id).padStart(8, '0')}`;
    const items = Array.isArray(o.items) ? o.items : [];
    const printWin = window.open('', '_blank', 'width=750,height=850');
    if (!printWin) return window.showToast('Please allow popups to print packing slip.', 'error');

    let subtotalSum = 0;
    const rows = items.length > 0
        ? items.map(it => {
            const qty = parseInt(it.quantity, 10) || 1;
            const price = parseFloat(it.price) || 0;
            subtotalSum += qty * price;
            return `<tr><td><strong>${escapeHtml(it.name || 'Toy #' + it.id)}</strong> (Qty: ${qty})</td><td style="text-align:right">RM${(qty * price).toFixed(2)}</td></tr>`;
        }).join('')
        : '<tr><td colspan="2" style="color:#64748b; text-align:center;">No itemized breakdown recorded for this order.</td></tr>';
    const shippingFee = o.shipping_fee !== undefined ? parseFloat(o.shipping_fee) : 0;

    printWin.document.write(`<!DOCTYPE html><html><head><title>Packing Slip #${o.id}</title><style>body{font-family:system-ui,sans-serif;padding:40px;color:#1e293b;max-width:680px;margin:auto}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{padding:10px;border-bottom:1px solid #e2e8f0;text-align:left}</style></head><body><h2>🧸 PETTOY STORE - PACKING SLIP #${o.id}</h2><p><strong>Recipient:</strong> ${escapeHtml(customerName)} (${escapeHtml(phone)})<br><strong>Address:</strong> ${escapeHtml(fullAddress)}<br><strong>Courier:</strong> ${escapeHtml(courier)} · <code>${escapeHtml(trackNo)}</code></p><table><thead><tr><th>Item</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}<tr><td>Delivery Fee</td><td style="text-align:right">${shippingFee === 0 ? 'FREE' : `RM${shippingFee.toFixed(2)}`}</td></tr><tr><th>Total Paid</th><th style="text-align:right">RM${o.total.toFixed(2)}</th></tr></tbody></table><script>window.onload=function(){window.print();};<\/script></body></html>`);
    printWin.document.close();
};

// --- SALES REPORTS & CSV ---
window.salesChartInstance = null;
window.updateChart = () => {
    const ctx = document.getElementById('salesChart');
    if (!ctx) return;

    const yearSelect = document.getElementById('report-year');
    const yearSet = new Set([new Date().getFullYear()]);
    localOrders.forEach(o => {
        const d = window.parseSqlDate(o.date);
        if (!isNaN(d.getTime())) yearSet.add(d.getFullYear());
    });
    const sortedYears = Array.from(yearSet).sort((a, b) => b - a);
    if (yearSelect && yearSelect.options.length === 0) {
        yearSelect.innerHTML = sortedYears.map(y => `<option value="${y}">${y}</option>`).join('');
    }
    const selectedYear = yearSelect ? (parseInt(yearSelect.value, 10) || sortedYears[0]) : new Date().getFullYear();
    const selectedMonth = document.getElementById('report-month')?.value || 'all';

    // Filter orders matching active report year/month for KPI summary cards
    const kpiOrders = localOrders.filter(o => {
        const d = window.parseSqlDate(o.date);
        if (isNaN(d.getTime()) || d.getFullYear() !== selectedYear) return false;
        if (selectedMonth !== 'all' && d.getMonth() !== parseInt(selectedMonth, 10)) return false;
        return true;
    });
    const activeKpiOrders = kpiOrders.filter(o => (o.status || '').toLowerCase() !== 'cancelled');
    const cancelledKpiCount = kpiOrders.length - activeKpiOrders.length;
    const kpiRevenue = activeKpiOrders.reduce((acc, o) => acc + (parseFloat(o.total) || 0), 0);
    const kpiAvg = activeKpiOrders.length > 0 ? (kpiRevenue / activeKpiOrders.length) : 0;

    if (document.getElementById('kpi-total-revenue')) document.getElementById('kpi-total-revenue').textContent = `RM${kpiRevenue.toFixed(2)}`;
    if (document.getElementById('kpi-orders-count')) document.getElementById('kpi-orders-count').textContent = String(activeKpiOrders.length);
    if (document.getElementById('kpi-avg-order')) document.getElementById('kpi-avg-order').textContent = `RM${kpiAvg.toFixed(2)}`;
    if (document.getElementById('kpi-cancelled-count')) document.getElementById('kpi-cancelled-count').textContent = String(cancelledKpiCount);

    if (typeof Chart === 'undefined') return;
    if (window.salesChartInstance) window.salesChartInstance.destroy();

    const labels = [];
    const data = [];

    if (selectedMonth === 'all') {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        if (yearSelect && yearSelect.value && yearSelect.value !== String(new Date().getFullYear())) {
            for (let m = 0; m < 12; m++) {
                labels.push(`${months[m]} ${selectedYear}`);
                const sum = localOrders.reduce((acc, o) => {
                    if ((o.status || '').toLowerCase() === 'cancelled') return acc;
                    const d = window.parseSqlDate(o.date);
                    return (!isNaN(d.getTime()) && d.getFullYear() === selectedYear && d.getMonth() === m) ? acc + o.total : acc;
                }, 0);
                data.push(sum);
            }
        } else {
            const now = new Date();
            for (let i = 5; i >= 0; i--) {
                const slotDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
                const targetY = slotDate.getFullYear();
                const targetM = slotDate.getMonth();
                labels.push(`${months[targetM]} ${targetY}`);
                const sum = localOrders.reduce((acc, o) => {
                    if ((o.status || '').toLowerCase() === 'cancelled') return acc;
                    const d = window.parseSqlDate(o.date);
                    return (!isNaN(d.getTime()) && d.getFullYear() === targetY && d.getMonth() === targetM) ? acc + o.total : acc;
                }, 0);
                data.push(sum);
            }
        }
    } else {
        const targetMonth = parseInt(selectedMonth, 10);
        const daysInMonth = new Date(selectedYear, targetMonth + 1, 0).getDate();
        const rev = new Array(daysInMonth).fill(0);
        localOrders.forEach(o => {
            if ((o.status || '').toLowerCase() === 'cancelled') return;
            const d = window.parseSqlDate(o.date);
            if (!isNaN(d.getTime()) && d.getFullYear() === selectedYear && d.getMonth() === targetMonth) {
                rev[d.getDate() - 1] += o.total;
            }
        });
        for (let i = 1; i <= daysInMonth; i++) { labels.push(`Day ${i}`); data.push(rev[i - 1]); }
    }

    window.salesChartInstance = new Chart(ctx, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Revenue (RM)', data, backgroundColor: '#10b981', borderRadius: 4 }] },
        options: { maintainAspectRatio: false, responsive: true, scales: { y: { beginAtZero: true } } }
    });
    setTimeout(syncSalesChartPrintImg, 150);
};

// Export Chart.js canvas as a PNG image into #salesChartPrintImg so browser print preview renders the chart
const syncSalesChartPrintImg = () => {
    const canvas = document.getElementById('salesChart');
    if (!canvas) return;
    let imgEl = document.getElementById('salesChartPrintImg');
    if (!imgEl && canvas.parentElement) {
        imgEl = document.createElement('img');
        imgEl.id = 'salesChartPrintImg';
        imgEl.alt = 'Sales Revenue Chart';
        canvas.parentElement.appendChild(imgEl);
    }
    if (!imgEl) return;
    try {
        imgEl.src = window.salesChartInstance ? window.salesChartInstance.toBase64Image('image/png', 1) : canvas.toDataURL('image/png');
    } catch (e) {
        try { imgEl.src = canvas.toDataURL('image/png'); } catch (_) {}
    }
};

window.printSalesReport = () => {
    syncSalesChartPrintImg();
    setTimeout(() => window.print(), 60);
};

globalThis.addEventListener('beforeprint', syncSalesChartPrintImg);

window.exportSalesCSV = () => {
    if (localOrders.length === 0) return window.showToast('No sales data available to export.', 'error');
    const headers = ['Order ID', 'Order Date', 'Customer Email', 'Recipient Name', 'Phone', 'Shipping Address', 'City', 'State', 'Postcode', 'Courier', 'Tracking Number', 'Shipping Fee (RM)', 'Total (RM)', 'Status'];
    const esc = (v) => `"${String(v || '').replace(/"/g, '""')}"`;

    const rows = localOrders.map(o => {
        const user = localUsers.find(u => String(u.id) === String(o.user_id));
        return [
            esc(o.id), esc(formatOrderDate(o.date)), esc(user?.email),
            esc(o.shipping_name || o.paymentName), esc(o.shipping_phone || user?.phone),
            esc(o.shipping_address), esc(o.shipping_city), esc(o.shipping_state), esc(o.shipping_postcode),
            esc(o.courier || 'J&T Express'), esc(o.tracking_number),
            esc((parseFloat(o.shipping_fee) || 0).toFixed(2)), esc(o.total.toFixed(2)), esc(o.status)
        ].join(',');
    });

    const blob = new Blob([[headers.join(','), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pettoystore_sales_report_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    window.showToast('Sales Report CSV exported successfully! 📥');
};

// --- ADMIN PROFILE (VIEW MODE / EDIT MODE) ---
const PROFILE_EDITABLE_IDS = ['prof-fname', 'prof-lname', 'prof-phone', 'prof-addr1', 'prof-city', 'prof-state', 'prof-zip'];

window.populateProfileForm = () => {
    const emailInput = document.getElementById('prof-email');
    if (emailInput) emailInput.value = sessionStorage.getItem('loggedInEmail') || '';
    const userId = String(sessionStorage.getItem('loggedInUserId'));
    const accountType = (sessionStorage.getItem('accountType') || 'admsta').toLowerCase();
    const user = (accountType === 'admsta'
        ? localAdmsta.find(u => String(u.id) === userId)
        : localUsers.find(u => String(u.id) === userId))
        || localAdmsta.find(u => String(u.id) === userId)
        || localUsers.find(u => String(u.id) === userId);
    if (!user) return;

    const fieldValues = {
        'prof-fname': user.firstName || '', 'prof-lname': user.lastName || '',
        'prof-phone': window.formatMyPhoneDigits(user.phone || ''),
        'prof-addr1': user.addr1 || '', 'prof-city': user.city || '',
        'prof-zip': user.zip || ''
    };
    Object.entries(fieldValues).forEach(([id, val]) => { const el = document.getElementById(id); if (el) el.value = val; });
    const extEl = document.getElementById('prof-phone-ext');
    if (extEl) extEl.value = '+60';
    window.setSelectValueCaseInsensitive(document.getElementById('prof-state'), user.state || '', '');
    const countryEl = document.getElementById('prof-country');
    if (countryEl) countryEl.value = 'Malaysia';
    window.bindMyPhoneInput(document.getElementById('prof-phone'));
};

window.toggleProfileEditMode = (isEditing) => {
    if (isEditing && (!sessionStorage.getItem('loggedInUserId') || sessionStorage.getItem('loggedInUserId') === 'null')) {
        return window.showToast('Please log in to edit your profile.', 'error');
    }
    PROFILE_EDITABLE_IDS.forEach(id => { const el = document.getElementById(id); if (el) el.disabled = !isEditing; });
    const passSec = document.getElementById('profile-password-section');
    if (passSec) passSec.style.display = isEditing ? 'block' : 'none';
    const editBtn = document.getElementById('profile-edit-btn');
    if (editBtn) editBtn.style.display = isEditing ? 'none' : 'inline-flex';
    const editActions = document.getElementById('profile-edit-actions');
    if (editActions) editActions.style.display = isEditing ? 'flex' : 'none';

    if (!isEditing) {
        ['prof-current-pass', 'prof-new-pass', 'prof-confirm-pass'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
        window.checkPasswordMatch();
        window.populateProfileForm();
    }
};

window.checkPasswordMatch = () => {
    const newPass = document.getElementById('prof-new-pass')?.value || '';
    const confirmPass = document.getElementById('prof-confirm-pass')?.value || '';
    const msg = document.getElementById('password-match-msg');
    const saveBtn = document.getElementById('profile-save-btn');
    if (!msg || !saveBtn) return;
    if (newPass || confirmPass) {
        if (newPass.length < 6) {
            msg.textContent = 'New password must be at least 6 characters'; msg.style.color = 'var(--danger)';
            saveBtn.disabled = true; saveBtn.style.opacity = '0.5'; saveBtn.style.cursor = 'not-allowed';
        } else if (newPass === confirmPass) {
            msg.textContent = 'Passwords match'; msg.style.color = 'var(--success)';
            saveBtn.disabled = false; saveBtn.style.opacity = '1'; saveBtn.style.cursor = 'pointer';
        } else {
            msg.textContent = 'Passwords do not match'; msg.style.color = 'var(--danger)';
            saveBtn.disabled = true; saveBtn.style.opacity = '0.5'; saveBtn.style.cursor = 'not-allowed';
        }
    } else {
        msg.textContent = ''; saveBtn.disabled = false; saveBtn.style.opacity = '1'; saveBtn.style.cursor = 'pointer';
    }
};

let isUpdatingAdminProfile = false;

window.handleUpdateProfile = async (event) => {
    event.preventDefault();
    if (isUpdatingAdminProfile) return;
    const userId = String(sessionStorage.getItem('loggedInUserId'));
    if (!userId || userId === 'null') return window.showToast('Session expired. Please log in again.', 'error');

    const zipVal = document.getElementById('prof-zip')?.value.trim() || '';
    const countryVal = document.getElementById('prof-country')?.value || 'Malaysia';
    const fnameVal = document.getElementById('prof-fname')?.value.trim() || '';
    if (!fnameVal) return window.showToast('First Name is required.', 'error');
    if (zipVal && countryVal === 'Malaysia' && !/^\d{5}$/.test(zipVal)) {
        return window.showToast('Please enter a valid 5-digit Malaysian postcode.', 'error');
    }

    const updatePayload = {
        id: userId,
        firstName: fnameVal,
        lastName: document.getElementById('prof-lname')?.value.trim() || '',
        phoneExt: document.getElementById('prof-phone-ext')?.value || '+60',
        phone: document.getElementById('prof-phone')?.value.trim() || '',
        addr1: document.getElementById('prof-addr1')?.value.trim() || '',
        city: document.getElementById('prof-city')?.value.trim() || '',
        state: document.getElementById('prof-state')?.value.trim() || '',
        zip: zipVal,
        country: countryVal,
        password: '',
        currentPassword: ''
    };

    const currentPass = document.getElementById('prof-current-pass')?.value || '';
    const newPass = document.getElementById('prof-new-pass')?.value || '';
    const confirmPass = document.getElementById('prof-confirm-pass')?.value || '';
    if (currentPass || newPass || confirmPass) {
        if (!currentPass || !newPass || !confirmPass) return window.showToast('Please fill out all 3 password fields to change your password.', 'error');
        if (newPass.length < 6) return window.showToast('New password must be at least 6 characters.', 'error');
        if (newPass !== confirmPass) return window.showToast('Your new passwords do not match.', 'error');
        updatePayload.password = newPass;
        updatePayload.currentPassword = currentPass;
    }

    const saveBtn = document.getElementById('profile-save-btn');
    const origText = saveBtn ? saveBtn.textContent : '';
    isUpdatingAdminProfile = true;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

    try {
        const result = await apiCall('updateProfile', { user: updatePayload });
        if (result.success) {
            if (result.token) {
                sessionStorage.setItem('authToken', result.token);
                window.persistFileSession?.();
            }
            window.showToast('Profile successfully updated.');
            await fetchStoreData({ fetchCart: false });
            window.toggleProfileEditMode(false);
        } else {
            window.showToast(result.error || 'Failed to update profile.', 'error');
        }
    } finally {
        isUpdatingAdminProfile = false;
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = origText; }
    }
};

window.initProfilePage = () => {
    document.querySelectorAll('.profile-auth-banner').forEach(el => el.remove());
    const userId = sessionStorage.getItem('loggedInUserId');
    if (!userId || userId === 'null') {
        const warn = document.createElement('div');
        warn.className = 'profile-auth-banner';
        warn.style.cssText = 'background:#fef3c7; border:1px solid #f59e0b; color:#92400e; padding:1rem; border-radius:8px; margin-bottom:1.5rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;';
        warn.innerHTML = '<span>ℹ️ <strong>Preview Mode:</strong> Log in to view and edit your saved administrator/staff account details.</span> <a href="../Guest/login.html" class="btn" style="padding:0.4rem 1rem; font-size:0.85rem;">Login Now</a>';
        document.querySelector('main')?.prepend(warn);
    }
    window.populateProfileForm();
    window.toggleProfileEditMode(false);
    window.bindMyPhoneInput(document.getElementById('prof-phone'));
};
