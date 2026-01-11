const adminTokenKey = 'admin_token';

function getAdminToken() {
  return localStorage.getItem(adminTokenKey);
}

function setAdminToken(token) {
  localStorage.setItem(adminTokenKey, token);
}

function clearAdminToken() {
  localStorage.removeItem(adminTokenKey);
}

async function adminFetch(path, options = {}) {
  const headers = options.headers || {};
  const token = getAdminToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!headers['Content-Type'] && options.body) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function showMessage(container, message, type = 'notice') {
  container.innerHTML = `<div class="${type}">${message}</div>`;
}

function setupAdminLogin() {
  const form = document.getElementById('adminLoginForm');
  const message = document.getElementById('message');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    try {
      const data = await adminFetch('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setAdminToken(data.token);
      window.location.href = 'admin-dashboard.html';
    } catch (error) {
      showMessage(message, error.message, 'error');
    }
  });
}

async function loadAdminDashboard() {
  const statsEl = document.getElementById('stats');
  const usersEl = document.getElementById('users');
  const withdrawalsEl = document.getElementById('withdrawals');
  const message = document.getElementById('message');
  try {
    const stats = await adminFetch('/api/admin/stats');
    statsEl.innerHTML = `
      <div class="card">
        <h3>Total Users</h3>
        <p>${stats.users}</p>
      </div>
      <div class="card">
        <h3>Pending Withdrawals</h3>
        <p>${stats.pendingWithdrawals}</p>
      </div>
      <div class="card">
        <h3>Total Balance</h3>
        <p>${stats.totalBalanceCoins} coins</p>
      </div>
    `;

    const users = await adminFetch('/api/admin/users');
    usersEl.innerHTML = users
      .map(
        (user) => `
        <tr>
          <td>${user.id}</td>
          <td>${user.name}</td>
          <td>${user.username}</td>
          <td>${user.balance_coins}</td>
          <td>${user.is_blocked ? 'Blocked' : 'Active'}</td>
          <td>
            <button data-action="${user.is_blocked ? 'unblock' : 'block'}" data-id="${user.id}">
              ${user.is_blocked ? 'Unblock' : 'Block'}
            </button>
            <button data-action="adjust" data-id="${user.id}">Adjust</button>
          </td>
        </tr>`
      )
      .join('');

    const withdrawals = await adminFetch('/api/admin/withdrawals?status=PENDING');
    withdrawalsEl.innerHTML = withdrawals
      .map(
        (item) => `
        <tr>
          <td>${item.id}</td>
          <td>${item.user_id}</td>
          <td>${item.method}</td>
          <td>${item.account}</td>
          <td>${item.amount_coins}</td>
          <td>
            <button data-action="approve" data-id="${item.id}">Approve</button>
            <button data-action="reject" data-id="${item.id}">Reject</button>
          </td>
        </tr>`
      )
      .join('');
  } catch (error) {
    showMessage(message, error.message, 'error');
  }
}

function setupAdminActions() {
  const usersTable = document.getElementById('users');
  const withdrawalsTable = document.getElementById('withdrawals');
  const modal = document.getElementById('adjustModal');
  const modalForm = document.getElementById('adjustForm');
  const modalClose = document.getElementById('closeModal');
  let activeUserId = null;

  usersTable.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    if (action === 'adjust') {
      activeUserId = id;
      modal.classList.add('active');
      return;
    }
    await adminFetch(`/api/admin/users/${id}/${action}`, { method: 'POST' });
    await loadAdminDashboard();
  });

  withdrawalsTable.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    const note = prompt('Enter admin note');
    if (!note) return;
    await adminFetch(`/api/admin/withdrawals/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ note })
    });
    await loadAdminDashboard();
  });

  modalClose.addEventListener('click', () => {
    modal.classList.remove('active');
  });

  modalForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(modalForm));
    await adminFetch(`/api/admin/users/${activeUserId}/adjust`, {
      method: 'POST',
      body: JSON.stringify({
        amountCoins: Number(payload.amountCoins),
        note: payload.note
      })
    });
    modal.classList.remove('active');
    modalForm.reset();
    await loadAdminDashboard();
  });
}

function setupAdminLogout() {
  const logout = document.getElementById('adminLogout');
  if (!logout) return;
  logout.addEventListener('click', () => {
    clearAdminToken();
    window.location.href = 'admin-login.html';
  });
}

const page = document.body.dataset.page;
if (page === 'admin-login') setupAdminLogin();
if (page === 'admin-dashboard') {
  loadAdminDashboard();
  setupAdminActions();
}
setupAdminLogout();
