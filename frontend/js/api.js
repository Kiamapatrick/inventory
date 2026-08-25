const API_BASE = 'http://localhost:5000/api';

function getToken() {
  return localStorage.getItem('token');
}

function getUser() {
  const u = localStorage.getItem('user');
  return u ? JSON.parse(u) : null;
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = 'login.html';
}

function requireAuth() {
  const token = getToken();
  const user = getUser();
  if (!token || !user) {
    window.location.href = 'login.html';
    return false;
  }
  return true;
}

function setupNav() {
  const user = getUser();
  if (!user) return;

  const nameEl = document.getElementById('nav-username');
  const roleEl = document.getElementById('nav-role');
  if (nameEl) nameEl.textContent = user.username;
  if (roleEl) {
    roleEl.textContent = user.role;
    roleEl.className = `role-badge ${user.role}`;
  }

  // Mark active nav link
  const links = document.querySelectorAll('.nav-links a');
  links.forEach(link => {
    if (link.href.includes(window.location.pathname.split('/').pop())) {
      link.classList.add('active');
    }
  });
}

async function apiFetch(endpoint, options = {}) {
  const token = getToken();
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
      ...options.headers
    }
  });

  const data = await response.json();

  if (response.status === 401) {
    logout();
    return;
  }

  return { ok: response.ok, status: response.status, data };
}

function showAlert(id, msg, type = 'success') {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.className = `alert alert-${type} show`;
  setTimeout(() => el.classList.remove('show'), 4000);
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-KE', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function formatMoney(amount) {
  return `KES ${Number(amount).toLocaleString('en-KE', { minimumFractionDigits: 0 })}`;
}

async function initializePayment(saleIds, customerDetails = {}) {
  const result = await apiFetch('/payments/initialize', {
    method: 'POST',
    body: JSON.stringify({ saleIds, ...customerDetails })
  });
  return result;
}

async function verifyPayment(reference) {
  const result = await apiFetch(`/payments/verify/${reference}`);
  return result;
}

async function getPaymentHistory(filters = {}) {
  const params = new URLSearchParams(filters).toString();
  const result = await apiFetch(`/payments/history?${params}`);
  return result;
}

async function sendWhatsAppReceipt(phone, receiptData) {
  const result = await apiFetch('/whatsapp/send-receipt', {
    method: 'POST',
    body: JSON.stringify({ phone, receiptData })
  });
  return result;
}

async function sendWhatsAppAlert(phone, alertData) {
  const result = await apiFetch('/whatsapp/send-alert', {
    method: 'POST',
    body: JSON.stringify({ phone, alertData })
  });
  return result;
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('SW registered:', reg.scope))
      .catch(err => console.log('SW registration failed:', err));
  }
}

function checkOnlineStatus() {
  const updateStatus = () => {
    const indicator = document.getElementById('online-indicator');
    if (indicator) {
      indicator.textContent = navigator.onLine ? 'Online' : 'Offline';
      indicator.className = `online-indicator ${navigator.onLine ? 'online' : 'offline'}`;
    }
  };
  window.addEventListener('online', updateStatus);
  window.addEventListener('offline', updateStatus);
  updateStatus();
}
