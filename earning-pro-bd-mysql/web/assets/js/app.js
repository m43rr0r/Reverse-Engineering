const apiBase = '';

const tokenKey = 'token';

function getToken() {
  return localStorage.getItem(tokenKey);
}

function setToken(token) {
  localStorage.setItem(tokenKey, token);
}

function clearToken() {
  localStorage.removeItem(tokenKey);
}

async function apiFetch(path, options = {}) {
  const headers = options.headers || {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!headers['Content-Type'] && options.body) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function showMessage(container, message, type = 'notice') {
  container.innerHTML = `<div class="${type}">${message}</div>`;
}

function setupRegister() {
  const form = document.getElementById('registerForm');
  const message = document.getElementById('message');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    try {
      const data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setToken(data.token);
      window.location.href = 'dashboard.html';
    } catch (error) {
      showMessage(message, error.message, 'error');
    }
  });
}

function setupLogin() {
  const form = document.getElementById('loginForm');
  const message = document.getElementById('message');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setToken(data.token);
      window.location.href = 'dashboard.html';
    } catch (error) {
      showMessage(message, error.message, 'error');
    }
  });
}

async function loadDashboard() {
  const balanceEl = document.getElementById('balance');
  const ledgerEl = document.getElementById('ledger');
  const message = document.getElementById('message');
  try {
    const user = await apiFetch('/api/user/me');
    balanceEl.textContent = `${user.balance_coins} coins`;
    const ledger = await apiFetch('/api/user/ledger');
    ledgerEl.innerHTML = ledger
      .map(
        (item) => `
          <tr>
            <td>${item.type}</td>
            <td>${item.amount_coins}</td>
            <td>${new Date(item.created_at).toLocaleString()}</td>
          </tr>`
      )
      .join('');
  } catch (error) {
    showMessage(message, error.message, 'error');
  }
}

function setupEarn() {
  const button = document.getElementById('demoEarn');
  const message = document.getElementById('message');
  const balanceEl = document.getElementById('balance');
  button.addEventListener('click', async () => {
    try {
      const result = await apiFetch('/api/earn/demo-complete', { method: 'POST' });
      if (balanceEl) {
        balanceEl.textContent = `${result.balance} coins`;
      }
      showMessage(message, 'Demo credit added. Real offers are credited via secure postback.', 'notice');
    } catch (error) {
      showMessage(message, error.message, 'error');
    }
  });
}

function setupWithdraw() {
  const form = document.getElementById('withdrawForm');
  const message = document.getElementById('message');
  const historyEl = document.getElementById('withdrawHistory');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const payload = {
      method: formData.get('method'),
      account: formData.get('account'),
      amountCoins: Number(formData.get('amountCoins'))
    };
    try {
      await apiFetch('/api/withdrawals/request', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showMessage(message, 'Withdrawal requested successfully.', 'notice');
      form.reset();
      await loadWithdrawals(historyEl);
    } catch (error) {
      showMessage(message, error.message, 'error');
    }
  });
  loadWithdrawals(historyEl).catch((error) => showMessage(message, error.message, 'error'));
}

async function loadWithdrawals(container) {
  const rows = await apiFetch('/api/withdrawals/mine');
  container.innerHTML = rows
    .map(
      (item) => `
        <tr>
          <td>${item.method}</td>
          <td>${item.account}</td>
          <td>${item.amount_coins}</td>
          <td>${item.status}</td>
          <td>${new Date(item.created_at).toLocaleDateString()}</td>
        </tr>`
    )
    .join('');
}

function setupLogout() {
  const logout = document.getElementById('logout');
  if (!logout) return;
  logout.addEventListener('click', () => {
    clearToken();
    window.location.href = 'login.html';
  });
}

const page = document.body.dataset.page;
if (page === 'register') setupRegister();
if (page === 'login') setupLogin();
if (page === 'dashboard') loadDashboard();
if (page === 'earn') setupEarn();
if (page === 'withdraw') setupWithdraw();
setupLogout();
