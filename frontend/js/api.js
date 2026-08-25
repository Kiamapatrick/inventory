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

// Customer API
async function createCustomer(data) {
  return apiFetch('/customers', { method: 'POST', body: JSON.stringify(data) });
}

async function getCustomers(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/customers?${query}`);
}

async function getCustomer(id) {
  return apiFetch(`/customers/${id}`);
}

async function getCustomerStatement(id, params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/customers/${id}/statement?${query}`);
}

async function getCustomerBalance(id) {
  return apiFetch(`/customers/${id}/balance`);
}

async function updateCustomer(id, data) {
  return apiFetch(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

// Credit API
async function recordCreditSale(data) {
  return apiFetch('/credit/sale', { method: 'POST', body: JSON.stringify(data) });
}

async function recordPayment(data) {
  return apiFetch('/credit/payment', { method: 'POST', body: JSON.stringify(data) });
}

async function recordAdjustment(data) {
  return apiFetch('/credit/adjustment', { method: 'POST', body: JSON.stringify(data) });
}

async function getCreditTransactions(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/credit/transactions?${query}`);
}

async function triggerReminder(data) {
  return apiFetch('/credit/reminder/trigger', { method: 'POST', body: JSON.stringify(data) });
}

// Invoice API
async function getInvoices(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/invoices?${query}`);
}

async function getInvoice(id) {
  return apiFetch(`/invoices/${id}`);
}

async function retryTimsSubmission(id) {
  return apiFetch(`/invoices/${id}/retry-tims`, { method: 'POST' });
}

async function cancelInvoice(id, reason) {
  return apiFetch(`/invoices/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
}

// TIMS API
async function getTimsStatus() {
  return apiFetch('/tims/status');
}

async function pairTimsDevice() {
  return apiFetch('/tims/pair', { method: 'POST' });
}

async function submitInvoiceToTims(id) {
  return apiFetch(`/tims/invoice/${id}/submit`, { method: 'POST' });
}

async function getZReport(date) {
  return apiFetch(`/tims/z-report?date=${date}`);
}

async function getFailedTimsSubmissions() {
  return apiFetch('/tims/failed');
}

async function retryFailedTimsSubmission(id) {
  return apiFetch(`/tims/retry/${id}`, { method: 'POST' });
}

// Reports API
async function getZReportData(date) {
  return apiFetch(`/reports/z-report?date=${date}`);
}

async function getVatReturn(month) {
  return apiFetch(`/reports/vat-return?month=${month}`);
}

async function getTimsAudit(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/reports/tims-audit?${query}`);
}

async function getReceivables(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/reports/receivables?${query}`);
}

async function getSalesSummary(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/reports/sales-summary?${query}`);
}

// Location API
async function createLocation(data) {
  return apiFetch('/locations', { method: 'POST', body: JSON.stringify(data) });
}

async function getLocations(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/locations?${query}`);
}

async function getLocation(id) {
  return apiFetch(`/locations/${id}`);
}

async function getLocationStock(id, params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/locations/${id}/stock?${query}`);
}

async function updateLocation(id, data) {
  return apiFetch(`/locations/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

async function deleteLocation(id) {
  return apiFetch(`/locations/${id}`, { method: 'DELETE' });
}

// Stock Transfer API
async function createTransfer(data) {
  return apiFetch('/transfers', { method: 'POST', body: JSON.stringify(data) });
}

async function getTransfers(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/transfers?${query}`);
}

async function getTransfer(id) {
  return apiFetch(`/transfers/${id}`);
}

async function approveTransfer(id, dispatchNotes) {
  return apiFetch(`/transfers/${id}/approve`, { method: 'POST', body: JSON.stringify({ dispatchNotes }) });
}

async function dispatchTransfer(id, dispatchNotes) {
  return apiFetch(`/transfers/${id}/dispatch`, { method: 'POST', body: JSON.stringify({ dispatchNotes }) });
}

async function receiveTransfer(id, receivedItems, receiveNotes) {
  return apiFetch(`/transfers/${id}/receive`, { method: 'POST', body: JSON.stringify({ receivedItems, receiveNotes }) });
}

async function cancelTransfer(id, reason) {
  return apiFetch(`/transfers/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
}

async function getPendingTransfers(locationId) {
  const query = locationId ? `?locationId=${locationId}` : '';
  return apiFetch(`/transfers/pending${query}`);
}

// Supplier API
async function createSupplier(data) {
  return apiFetch('/suppliers', { method: 'POST', body: JSON.stringify(data) });
}

async function getSuppliers(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/suppliers?${query}`);
}

async function getSupplier(id) {
  return apiFetch(`/suppliers/${id}`);
}

async function updateSupplier(id, data) {
  return apiFetch(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

async function deleteSupplier(id) {
  return apiFetch(`/suppliers/${id}`, { method: 'DELETE' });
}

// Purchase Order API
async function createPO(data) {
  return apiFetch('/purchase-orders', { method: 'POST', body: JSON.stringify(data) });
}

async function getPOs(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/purchase-orders?${query}`);
}

async function getPO(id) {
  return apiFetch(`/purchase-orders/${id}`);
}

async function sendPO(id) {
  return apiFetch(`/purchase-orders/${id}/send`, { method: 'POST' });
}

async function acknowledgePO(id, data) {
  return apiFetch(`/purchase-orders/${id}/acknowledge`, { method: 'POST', body: JSON.stringify(data) });
}

async function confirmPO(id) {
  return apiFetch(`/purchase-orders/${id}/confirm`, { method: 'POST' });
}

async function receivePO(id, receivedItems, receiveNotes) {
  return apiFetch(`/purchase-orders/${id}/receive`, { method: 'POST', body: JSON.stringify({ receivedItems, receiveNotes }) });
}

async function cancelPO(id, reason) {
  return apiFetch(`/purchase-orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
}

async function getReorderSuggestions(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/purchase-orders/reorder-suggestions?${query}`);
}

// Africa's Talking API
async function sendSMS(data) {
  return apiFetch('/africastalking/sms', { method: 'POST', body: JSON.stringify(data) });
}

async function getATBalance() {
  return apiFetch('/africastalking/balance');
}

// Intelligence API
async function processVoiceCommand(text) {
  return apiFetch('/intelligence/voice', {
    method: 'POST',
    body: JSON.stringify({ text })
  });
}

async function getVoiceCommands() {
  return apiFetch('/intelligence/voice/commands');
}

async function getSmartAlertsReport() {
  return apiFetch('/intelligence/alerts/stock-health');
}

async function triggerSmartAlertsCheck() {
  return apiFetch('/intelligence/alerts/check', { method: 'POST' });
}

async function getDemandForecast(itemName, size, params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/forecast/${encodeURIComponent(itemName)}/${encodeURIComponent(size)}?${query}`);
}

async function getReorderRecommendations(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/reorder-recommendations?${query}`);
}

async function getCohortAnalysis(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/cohort?${query}`);
}

async function getABCAnalysis(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/abc?${query}`);
}

async function getMarginAnalysis(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/margin?${query}`);
}

async function getCustomerAnalytics(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/customers?${query}`);
}

async function getSalesTrends(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/trends?${query}`);
}

async function getTopProducts(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/top-products?${query}`);
}

async function getStaffPerformance(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/staff?${query}`);
}

async function getDashboardAnalytics(params = {}) {
  const query = new URLSearchParams(params).toString();
  return apiFetch(`/intelligence/analytics/dashboard?${query}`);
}
