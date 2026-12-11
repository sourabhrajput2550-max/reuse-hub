/* ===================== Core: state, helpers, router, navigation ===================== */
const state = { user: null, ngos: [] };
const LOADER = '<div class="loader"><span></span><span></span><span></span></div>';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const STATUS_LABEL = {
  requested: 'Requested', accepted: 'Accepted', scheduled: 'Scheduled', collected: 'Collected',
  received: 'Received', rejected: 'Rejected', cancelled: 'Cancelled',
};
const badge = (s) => `<span class="badge badge-${s}">${STATUS_LABEL[s] || s}</span>`;
const dashboardFor = (u) => ({ donor: 'my-donations', ngo: 'ngo', admin: 'admin' }[u?.role] || '');
const go = (hash) => (location.hash === hash ? router() : (location.hash = hash));
const closeNav = () => $('.nav-links')?.classList.remove('open');

function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.classList.add('hide'), 2800);
  setTimeout(() => el.remove(), 3200);
}

function openModal(title, bodyHtml, onReady) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-backdrop" id="bd"><div class="modal"><h3>${title}</h3>${bodyHtml}</div></div>`;
  const close = () => (root.innerHTML = '');
  $('#bd').addEventListener('click', (e) => { if (e.target.id === 'bd') close(); });
  onReady?.(root.querySelector('.modal'), close);
}

function statCard(num, label, cls = '') {
  return `<div class="stat ${cls}"><div class="num" data-count="${Number(num) || 0}">0</div><div class="label">${label}</div></div>`;
}

function animateCounters(root = document) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count);
    const start = performance.now();
    const step = (t) => {
      const p = Math.min((t - start) / 1100, 1);
      el.textContent = Math.floor(target * (1 - Math.pow(1 - p, 3))).toLocaleString('en-IN');
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function revealOnScroll() {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
}

async function refreshUser() {
  if (!API.token) { state.user = null; return; }
  try {
    ({ user: state.user } = await API.get('/auth/me'));
  } catch {
    API.setToken(null);
    state.user = null;
  }
}

async function loadUnread() {
  try {
    const { unread } = await API.get('/notifications');
    const el = $('#unread');
    if (el) { el.hidden = !unread; el.textContent = unread; }
  } catch { /* ignore */ }
}

function renderNav() {
  const u = state.user;
  const links = !u ? [['#/ngos', 'Browse NGOs']]
    : u.role === 'donor' ? [['#/my-donations', 'My Donations'], ['#/donate', 'Donate Now'], ['#/ngos', 'Organisations']]
    : u.role === 'ngo' ? [['#/ngo', 'Requests'], ['#/ngos', 'Directory']]
    : [['#/admin', 'Admin Panel'], ['#/ngos', 'Directory']];
  const current = location.hash.split('?')[0];

  $('#navbar').innerHTML = `
    <div class="nav-inner">
      <a href="#/" class="brand" onclick="closeNav()">♻️ Re<span>Use</span> Hub</a>
      <button class="nav-toggle" aria-label="Toggle menu" onclick="$('.nav-links').classList.toggle('open')">☰</button>
      <nav class="nav-links">
        ${links.map(([h, t]) => `<a href="${h}" class="${current === h ? 'active' : ''}" onclick="closeNav()">${t}</a>`).join('')}
        ${u ? `
          <a href="#/notifications" class="bell" onclick="closeNav()" title="Notifications">🔔<span class="dot" id="unread" hidden>0</span></a>
          <a href="#/profile" onclick="closeNav()">👤 ${esc(u.name.split(' ')[0])}</a>
          <button class="btn btn-ghost btn-sm" onclick="logout()">Logout</button>`
        : `
          <a href="#/login" class="btn btn-outline btn-sm" onclick="closeNav()">Login</a>
          <a href="#/register" class="btn btn-primary btn-sm" onclick="closeNav()">Join Free</a>`}
      </nav>
    </div>`;
  if (u) loadUnread();
}

function logout() {
  API.setToken(null);
  state.user = null;
  toast('You have been logged out', 'info');
  go('#/');
}

/* ---------- Routes ---------- */
const routes = () => [
  { path: '', view: viewLanding },
  { path: 'login', view: viewLogin, guest: true },
  { path: 'register', view: viewRegister, guest: true },
  { path: 'ngos', view: viewNgos },
  { path: 'donate', view: viewDonate, roles: ['donor'] },
  { path: 'donate/:ngoId', view: viewDonate, roles: ['donor'] },
  { path: 'my-donations', view: viewMyDonations, roles: ['donor'] },
  { path: 'ngo', view: viewNgoDashboard, roles: ['ngo'] },
  { path: 'admin', view: viewAdmin, roles: ['admin'] },
  { path: 'notifications', view: viewNotifications, auth: true },
  { path: 'profile', view: viewProfile, auth: true },
];

function matchRoute(path) {
  const parts = path.split('/').filter(Boolean);
  for (const route of routes()) {
    const segs = route.path.split('/').filter(Boolean);
    if (segs.length !== parts.length) continue;
    const params = {};
    const ok = segs.every((s, i) => {
      if (s.startsWith(':')) { params[s.slice(1)] = decodeURIComponent(parts[i]); return true; }
      return s === parts[i];
    });
    if (ok) return { route, params };
  }
  return null;
}

async function router() {
  await refreshUser();
  renderNav();

  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const match = matchRoute(path);
  if (!match) {
    $('#app').innerHTML = `<div class="card empty"><div class="big-emoji">🧭</div><h3>Page not found</h3><p class="muted">The page you're looking for doesn't exist.</p><br><a class="btn btn-primary" href="#/">Go home</a></div>`;
    return;
  }

  const { route, params } = match;
  if (route.guest && state.user) return go(`#/${dashboardFor(state.user)}`);
  if ((route.auth || route.roles) && !state.user) return go('#/login');
  if (route.roles && !route.roles.includes(state.user.role)) return go(`#/${dashboardFor(state.user)}`);

  $('#app').innerHTML = LOADER;
  window.scrollTo({ top: 0 });
  try {
    await route.view(params);
    animateCounters($('#app'));
    revealOnScroll();
  } catch (err) {
    $('#app').innerHTML = `<div class="card empty"><div class="big-emoji">⚠️</div><h3>Something went wrong</h3><p class="muted">${esc(err.message)}</p></div>`;
  }
}

/* ===================== Public pages ===================== */
async function viewLanding() {
  const [impact, { ngos }, { categories }] = await Promise.all([
    API.get('/ngos/impact'),
    API.get('/ngos'),
    API.get('/ngos/categories'),
  ]);
  const ctaHref = state.user ? `#/${dashboardFor(state.user)}` : '#/register';

  $('#app').innerHTML = `
    <section class="hero fade-in">
      <span class="blob b1"></span><span class="blob b2"></span>
      <div class="hero-text">
        <span class="pill">🌱 Sustainable giving, made simple</span>
        <h1>Give your unused things a <span class="grad">second life</span></h1>
        <p>Donate clothes and household items to verified NGOs, orphanages and shelters. Book a doorstep pickup in minutes and track every donation from request to receipt.</p>
        <div class="cta-row">
          <a class="btn btn-primary btn-lg" href="${ctaHref}">${state.user ? 'Go to my dashboard →' : 'Start donating →'}</a>
          <a class="btn btn-outline btn-lg" href="#/ngos">Explore organisations</a>
        </div>
      </div>
      <div class="hero-emoji">👕🧸🛋️</div>
    </section>

    <section class="stats">
      ${statCard(impact.donations, 'Donations scheduled')}
      ${statCard(impact.items, 'Items given a new home', 'amber')}
      ${statCard(impact.ngos, 'Verified organisations', 'blue')}
      ${statCard(impact.donors, 'Community donors', 'red')}
    </section>

    <section>
      <div class="section-title"><h2>How it works</h2></div>
      <div class="grid">
        ${[
          ['1', 'List your items', 'Pick categories and describe what you have to give.'],
          ['2', 'Choose an organisation', 'Select a verified NGO, orphanage or shelter.'],
          ['3', 'Schedule pickup', 'Pick a date and time slot that suits your day.'],
          ['4', 'Track & celebrate', 'Follow every status update until it is received.'],
        ].map(([n, t, d]) => `
          <div class="card hoverable reveal step-card">
            <div class="step-num">${n}</div>
            <h3>${t}</h3>
            <p class="muted">${d}</p>
          </div>`).join('')}
      </div>
    </section>

    <section>
      <div class="section-title"><h2>Featured organisations</h2><a href="#/ngos">View all →</a></div>
      <div class="grid">${ngos.slice(0, 3).map(ngoCard).join('') || '<p class="muted">No organisations yet.</p>'}</div>
    </section>

    <section>
      <div class="section-title"><h2>What can you donate?</h2></div>
      <div class="chips-wrap">${categories.map((c) => `<span class="chip static">${esc(c.name)}</span>`).join('')}</div>
    </section>

    <section class="cta-banner reveal">
      <div>
        <h2>Every item deserves a second life 💚</h2>
        <p class="muted">Join our growing community of donors making a difference, one pickup at a time.</p>
      </div>
      <a class="btn btn-primary btn-lg" href="${state.user?.role === 'donor' ? '#/donate' : '#/register'}">${state.user?.role === 'donor' ? 'Schedule a pickup' : 'Join for free'}</a>
    </section>`;
}

function viewLogin() {
  $('#app').innerHTML = `
    <div class="auth-wrap fade-in">
      <div class="card auth-card">
        <h2>Welcome back 👋</h2>
        <p class="muted">Log in to manage your donations.</p>
        <div class="demo-row">
          <small>Demo:</small>
          <button type="button" class="chip" onclick="fillLogin('donor@donate.local')">Donor</button>
          <button type="button" class="chip" onclick="fillLogin('ngo@donate.local')">NGO</button>
          <button type="button" class="chip" onclick="fillLogin('admin@donate.local','admin123')">Admin</button>
        </div>
        <form id="loginForm">
          <div class="form-group"><label>Email</label><input type="email" name="email" required /></div>
          <div class="form-group"><label>Password</label><input type="password" name="password" required /></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">Log in</button>
        </form>
        <p class="muted center">New here? <a href="#/register">Create an account</a></p>
      </div>
    </div>`;

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Logging in...';
    try {
      const { token, user } = await API.post('/auth/login', Object.fromEntries(new FormData(e.target)));
      API.setToken(token);
      state.user = user;
      toast(`Welcome back, ${user.name.split(' ')[0]}! 🌿`);
      go(`#/${dashboardFor(user)}`);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Log in';
    }
  });
}

function fillLogin(email, password = 'password123') {
  const f = $('#loginForm');
  f.email.value = email;
  f.password.value = password;
}

function viewRegister() {
  $('#app').innerHTML = `
    <div class="auth-wrap fade-in">
      <div class="card auth-card wide">
        <h2>Create your account</h2>
        <p class="muted">Join as a donor, or register your organisation.</p>
        <form id="regForm">
          <div class="radio-cards">
            <label class="choice"><input type="radio" name="role" value="donor" checked />
              <div><b>🤝 I want to donate</b><small>Schedule pickups and track your impact</small></div></label>
            <label class="choice"><input type="radio" name="role" value="ngo" />
              <div><b>🏠 I am an organisation</b><small>NGO, orphanage or shelter (needs verification)</small></div></label>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Full name</label><input name="name" required /></div>
            <div class="form-group"><label>Email</label><input type="email" name="email" required /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Password</label><input type="password" name="password" minlength="6" required /></div>
            <div class="form-group"><label>Phone</label><input name="phone" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>City</label><input name="city" required /></div>
            <div class="form-group" id="orgTypeGroup">
              <label>Organisation type</label>
              <select name="orgType">
                <option>NGO</option><option>Orphanage</option><option>Shelter</option><option>Community Center</option>
              </select>
            </div>
          </div>
          <div class="form-group"><label>Address</label><input name="address" /></div>
          <div class="form-group"><label>About you / your organisation</label><textarea name="description"></textarea></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">Create account</button>
        </form>
        <p class="muted center">Already registered? <a href="#/login">Log in</a></p>
      </div>
    </div>`;

  const form = $('#regForm');
  const syncRole = () => {
    $('#orgTypeGroup').style.display = form.role.value === 'ngo' ? '' : 'none';
  };
  form.querySelectorAll('input[name=role]').forEach((r) => r.addEventListener('change', syncRole));
  syncRole();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      const { token, user } = await API.post('/auth/register', data);
      API.setToken(token);
      state.user = user;
      toast(user.role === 'ngo' ? 'Registered! Your account is pending verification.' : 'Account created. Welcome! 🎉', 'info');
      go(`#/${dashboardFor(user)}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

function ngoCard(n) {
  const action = state.user?.role === 'donor'
    ? `<a class="btn btn-primary btn-sm" href="#/donate/${n.id}">Donate here</a>`
    : !state.user ? `<a class="btn btn-outline btn-sm" href="#/login">Login to donate</a>` : '';
  return `
    <div class="card hoverable reveal org-card">
      <div class="org-head">
        <div class="avatar">${esc(n.name[0])}</div>
        <div><h3>${esc(n.name)}</h3><small class="muted">📍 ${esc(n.city)} · ${esc(n.orgType)}</small></div>
      </div>
      <p class="muted">${esc(n.description)}</p>
      <div class="org-foot"><span class="tag">✅ Verified</span>${action}</div>
    </div>`;
}

async function viewNgos() {
  $('#app').innerHTML = `
    <div class="page-head fade-in">
      <h1>Verified Organisations</h1>
      <p class="muted">NGOs, orphanages and shelters ready to receive your donations.</p>
    </div>
    <div class="card search-card fade-in">
      <div class="search">
        <input id="q" placeholder="🔍  Search by name, city or cause..." />
        <select id="type">
          <option value="">All types</option><option>NGO</option><option>Orphanage</option><option>Shelter</option><option>Community Center</option>
        </select>
      </div>
    </div>
    <div id="ngoGrid" class="grid" style="margin-top:24px"></div>`;

  const draw = async () => {
    const q = encodeURIComponent($('#q').value);
    const type = encodeURIComponent($('#type').value);
    const { ngos } = await API.get(`/ngos?q=${q}&type=${type}`);
    $('#ngoGrid').innerHTML = ngos.length
      ? ngos.map(ngoCard).join('')
      : `<div class="card empty" style="grid-column:1/-1"><div class="big-emoji">🔎</div><h3>No organisations match your search</h3></div>`;
    revealOnScroll();
  };

  let timer;
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 300); });
  $('#type').addEventListener('change', draw);
  await draw();
}

/* ===================== Donor: schedule a donation ===================== */
async function viewDonate({ ngoId } = {}) {
  const [{ ngos }, { categories }] = await Promise.all([API.get('/ngos'), API.get('/ngos/categories')]);
  const me = state.user;
  const today = new Date().toISOString().split('T')[0];
  const catOptions = categories.map((c) => `<option>${esc(c.name)}</option>`).join('');
  const ngoOptions = ngos.map((n) => `<option value="${n.id}" ${n.id === ngoId ? 'selected' : ''}>${esc(n.name)} (${esc(n.city)})</option>`).join('');

  $('#app').innerHTML = `
    <div class="page-head fade-in">
      <h1>Schedule a Donation</h1>
      <p class="muted">Tell us what you have, and we'll arrange a doorstep pickup.</p>
    </div>
    <div class="donate-layout fade-in">
      <form id="donateForm" class="card">
        <h3 class="step">1 · Choose an organisation</h3>
        <div class="form-group">
          <select name="ngoId" required><option value="">Select an organisation</option>${ngoOptions}</select>
        </div>

        <h3 class="step">2 · Items to donate</h3>
        <div id="items"></div>
        <button type="button" class="btn btn-outline btn-sm" id="addItem">+ Add another item</button>

        <h3 class="step">3 · Pickup details</h3>
        <div class="form-group"><label>Pickup address</label><input name="pickupAddress" value="${esc(me.address)}" required /></div>
        <div class="form-row">
          <div class="form-group"><label>Pickup date</label><input type="date" name="pickupDate" min="${today}" required /></div>
          <div class="form-group"><label>Time slot</label>
            <select name="pickupTime">
              <option>9:00 AM - 12:00 PM</option><option>12:00 PM - 3:00 PM</option><option>3:00 PM - 6:00 PM</option>
            </select>
          </div>
        </div>
        <div class="form-group"><label>Notes for the pickup team (optional)</label><textarea name="notes" placeholder="e.g. Please ring the bell, items are bundled in two bags"></textarea></div>
        <button class="btn btn-primary btn-block btn-lg" type="submit">🚚 Request Doorstep Pickup</button>
      </form>

      <aside class="card summary">
        <h3>Donation summary</h3>
        <div id="summary" class="muted">No items added yet.</div>
        <div class="tips">
          <b>💡 Helpful tips</b>
          <ul>
            <li>Wash and dry clothes before pickup.</li>
            <li>Bundle items by category for faster collection.</li>
            <li>Working electronics help families the most.</li>
          </ul>
        </div>
      </aside>
    </div>`;

  const itemsBox = $('#items');
  const itemRow = () => `
    <div class="item-row">
      <select name="category">${catOptions}</select>
      <input name="name" placeholder="e.g. Winter jacket" required />
      <input name="quantity" type="number" min="1" value="1" required />
      <select name="condition"><option>Like New</option><option selected>Good</option><option>Fair</option></select>
      <button type="button" class="icon-btn" title="Remove item">✕</button>
    </div>`;

  const updateSummary = () => {
    const rows = [...itemsBox.querySelectorAll('.item-row')];
    const pieces = rows.reduce((s, r) => s + Number(r.querySelector('[name=quantity]').value || 0), 0);
    $('#summary').innerHTML = rows.length
      ? `<div class="sum-line"><span>Item types</span><b>${rows.length}</b></div>
         <div class="sum-line"><span>Total pieces</span><b>${pieces}</b></div>`
      : 'No items added yet.';
  };

  itemsBox.addEventListener('click', (e) => {
    if (!e.target.matches('.icon-btn')) return;
    if (itemsBox.children.length > 1) {
      e.target.closest('.item-row').remove();
      updateSummary();
    } else {
      toast('At least one item is required', 'error');
    }
  });
  itemsBox.addEventListener('input', updateSummary);
  $('#addItem').addEventListener('click', () => {
    itemsBox.insertAdjacentHTML('beforeend', itemRow());
    updateSummary();
  });
  itemsBox.insertAdjacentHTML('beforeend', itemRow());
  updateSummary();

  $('#donateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const items = [...itemsBox.querySelectorAll('.item-row')].map((r) => ({
      category: r.querySelector('[name=category]').value,
      name: r.querySelector('[name=name]').value,
      quantity: r.querySelector('[name=quantity]').value,
      condition: r.querySelector('[name=condition]').value,
    }));
    try {
      await API.post('/donations', {
        ngoId: f.ngoId.value,
        items,
        pickupAddress: f.pickupAddress.value,
        pickupDate: f.pickupDate.value,
        pickupTime: f.pickupTime.value,
        notes: f.notes.value,
      });
      toast('Pickup requested! 🎉');
      go('#/my-donations');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

/* ===================== Profile & notifications ===================== */
async function viewProfile() {
  const { user: u } = await API.get('/auth/me');
  state.user = u;
  const verifyLine = u.role === 'ngo'
    ? (u.verified ? '<p class="verified">✅ Verified organisation</p>' : '<p class="pending">⏳ Verification pending</p>')
    : '';

  $('#app').innerHTML = `
    <div class="page-head fade-in">
      <h1>My Profile</h1>
      <p class="muted">Keep your details up to date so pickups go smoothly.</p>
    </div>
    <div class="profile-grid fade-in">
      <div class="card profile-card">
        <div class="avatar big">${esc(u.name[0])}</div>
        <h3>${esc(u.name)}</h3>
        <span class="tag">${esc(u.role.toUpperCase())}</span>
        ${verifyLine}
        <p class="muted">${esc(u.email)}</p>
      </div>
      <form id="profileForm" class="card">
        <div class="form-row">
          <div class="form-group"><label>Name</label><input name="name" value="${esc(u.name)}" required /></div>
          <div class="form-group"><label>Phone</label><input name="phone" value="${esc(u.phone)}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>City</label><input name="city" value="${esc(u.city)}" /></div>
          <div class="form-group"><label>Address</label><input name="address" value="${esc(u.address)}" /></div>
        </div>
        <div class="form-group"><label>About</label><textarea name="description">${esc(u.description)}</textarea></div>
        <button class="btn btn-primary" type="submit">Save changes</button>
      </form>
    </div>`;

  $('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { user } = await API.put('/auth/profile', Object.fromEntries(new FormData(e.target)));
      state.user = user;
      toast('Profile updated ✨');
      renderNav();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

async function viewNotifications() {
  const { notifications, unread } = await API.get('/notifications');
  $('#app').innerHTML = `
    <div class="page-head row fade-in">
      <div><h1>Notifications</h1><p class="muted">${unread} unread</p></div>
      ${unread ? '<button class="btn btn-outline btn-sm" id="readAll">Mark all as read</button>' : ''}
    </div>
    <div class="stack fade-in">
      ${notifications.length
        ? notifications.map((n) => `
          <div class="card notif ${n.read ? '' : 'unread'}">
            <div class="notif-icon">🔔</div>
            <div><b>${esc(n.title)}</b><p class="muted">${esc(n.message)}</p><small class="muted">${fmtDateTime(n.createdAt)}</small></div>
          </div>`).join('')
        : `<div class="card empty"><div class="big-emoji">📭</div><h3>You're all caught up</h3><p class="muted">New updates will appear here.</p></div>`}
    </div>`;

  $('#readAll')?.addEventListener('click', async () => {
    await API.patch('/notifications/read-all');
    await loadUnread();
    viewNotifications();
  });
}

/* ---------- Boot ---------- */
function init() {
  $('#year').textContent = new Date().getFullYear();
  window.addEventListener('hashchange', router);
  router();
}
window.addEventListener('DOMContentLoaded', init);
