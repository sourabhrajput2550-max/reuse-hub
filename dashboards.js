/* ===================== Shared donation UI ===================== */
const FILTERS = [
  ['', 'All'], ['requested', 'Requested'], ['accepted', 'Accepted'],
  ['scheduled', 'Scheduled'], ['collected', 'Collected'], ['received', 'Received'],
];
const filterChips = (active) => FILTERS.map(([v, l]) => `<button class="chip ${v === active ? 'active' : ''}" data-filter="${v}">${l}</button>`).join('');

function donationActions(d, role) {
  const btn = (action, label, cls) => `<button class="btn btn-sm ${cls}" data-action="${action}" data-id="${d.id}">${label}</button>`;

  if (role === 'donor') {
    let out = '';
    if (['requested', 'accepted', 'scheduled'].includes(d.status)) out += btn('cancel', 'Cancel request', 'btn-danger');
    if (['accepted', 'scheduled', 'collected', 'received'].includes(d.status)) out += btn('complaint', '⚠️ Raise issue', 'btn-ghost');
    return out;
  }

  if (role === 'ngo') {
    const primary = {
      requested: btn('accept', '✅ Accept', 'btn-primary') + btn('reject', 'Decline', 'btn-danger'),
      accepted: btn('schedule', '🗓 Schedule pickup', 'btn-primary'),
      scheduled: btn('collect', '📦 Mark collected', 'btn-warn'),
      collected: btn('receive', '🎉 Confirm received', 'btn-primary'),
    }[d.status] || '';
    const issue = ['rejected', 'cancelled', 'received'].includes(d.status) ? '' : btn('complaint', '⚠️ Raise issue', 'btn-ghost');
    return primary + issue;
  }
  return '';
}

function donationCard(d, role) {
  const counterpart = role === 'donor' ? `🏠 ${esc(d.ngoName)}` : `🤝 ${esc(d.donorName)}`;
  const timeline = d.statusHistory.map((h) => `
    <li><b>${STATUS_LABEL[h.status]}</b> <span class="muted">${fmtDateTime(h.at)} · ${esc(h.by)}${h.note ? ` — ${esc(h.note)}` : ''}</span></li>`).join('');

  return `
    <div class="card reveal donation">
      <div class="donation-head">
        <div>
          <h3>${counterpart}</h3>
          <small class="muted">📍 ${esc(d.pickupAddress)} · 🗓 ${fmtDate(d.pickupDate)} · ⏰ ${esc(d.pickupTime)}</small>
        </div>
        ${badge(d.status)}
      </div>
      <div class="items">${d.items.map((i) => `<span class="item-chip">${esc(i.name)} × ${i.quantity} · ${esc(i.condition)}</span>`).join('')}</div>
      ${d.notes ? `<p class="muted note">"${esc(d.notes)}"</p>` : ''}
      <details class="timeline-wrap">
        <summary>View timeline</summary>
        <ol class="timeline">${timeline}</ol>
      </details>
      <div class="donation-actions">${donationActions(d, role)}</div>
    </div>`;
}

async function mountDonationList(role, listSel, filtersSel) {
  let current = '';

  const reload = async () => {
    const q = current ? `?status=${current}` : '';
    const { donations } = await API.get(`/donations${q}`);
    $(listSel).innerHTML = donations.length
      ? donations.map((d) => donationCard(d, role)).join('')
      : `<div class="card empty"><div class="big-emoji">📦</div><h3>No donations here yet</h3><p class="muted">Requests matching this filter will appear here.</p></div>`;
    $(filtersSel).innerHTML = filterChips(current);
    animateCounters($(listSel));
    revealOnScroll();
  };

  $(filtersSel).addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filter]');
    if (!chip) return;
    current = chip.dataset.filter;
    reload();
  });

  $(listSel).addEventListener('click', (e) => handleDonationAction(e, reload));
  await reload();
}

async function handleDonationAction(e, reload) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const { id, action } = btn.dataset;

  if (action === 'complaint') return openComplaint(id);
  if (action === 'schedule') return openSchedule(id, reload);
  if (action === 'cancel' && !confirm('Cancel this pickup request?')) return;

  const statusFor = { cancel: 'cancelled', accept: 'accepted', reject: 'rejected', collect: 'collected', receive: 'received' };
  try {
    await API.patch(`/donations/${id}/status`, { status: statusFor[action] });
    toast('Status updated ✅');
    reload();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openSchedule(id, reload) {
  openModal('🗓 Schedule pickup', `
    <form id="schForm">
      <div class="form-row">
        <div class="form-group"><label>Pickup date</label><input type="date" name="pickupDate" min="${new Date().toISOString().split('T')[0]}" required /></div>
        <div class="form-group"><label>Time slot</label>
          <select name="pickupTime"><option>9:00 AM - 12:00 PM</option><option>12:00 PM - 3:00 PM</option><option>3:00 PM - 6:00 PM</option></select>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" type="submit">Confirm schedule</button>
      </div>
    </form>`,
  (modal, close) => {
    modal.querySelector('[data-close]').onclick = close;
    modal.querySelector('#schForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await API.patch(`/donations/${id}/status`, { status: 'scheduled', pickupDate: f.pickupDate.value, pickupTime: f.pickupTime.value });
        close();
        toast('Pickup scheduled 🗓');
        reload();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  });
}

function openComplaint(id) {
  openModal('⚠️ Raise an issue', `
    <form id="cForm">
      <div class="form-group">
        <label>Describe the issue</label>
        <textarea name="message" minlength="10" required placeholder="Tell us what happened so we can help..."></textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-danger" type="submit">Submit issue</button>
      </div>
    </form>`,
  (modal, close) => {
    modal.querySelector('[data-close]').onclick = close;
    modal.querySelector('#cForm').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await API.post(`/donations/${id}/complaint`, { message: e.target.message.value });
        close();
        toast('Issue submitted. Our team will get back to you.', 'info');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  });
}

/* ===================== Donor dashboard ===================== */
async function viewMyDonations() {
  const { stats } = await API.get('/donations/stats');
  $('#app').innerHTML = `
    <div class="page-head row fade-in">
      <div>
        <h1>Hi ${esc(state.user.name.split(' ')[0])} 👋</h1>
        <p class="muted">Here's the difference you're making together.</p>
      </div>
      <a class="btn btn-primary btn-lg" href="#/donate">+ New donation</a>
    </div>
    <div class="stats fade-in">
      ${statCard(stats.total, 'Total donations')}
      ${statCard(stats.items, 'Items donated', 'amber')}
      ${statCard(stats.completed, 'Completed', 'blue')}
      ${statCard(stats.ngosHelped, 'Organisations helped', 'red')}
    </div>
    <div class="section-title"><h2>Your donations</h2><div class="chips" id="filters"></div></div>
    <div id="list" class="stack"></div>`;
  await mountDonationList('donor', '#list', '#filters');
}

/* ===================== NGO dashboard ===================== */
async function viewNgoDashboard() {
  const { donations } = await API.get('/donations');
  const count = (...statuses) => donations.filter((d) => statuses.includes(d.status)).length;
  const u = state.user;

  $('#app').innerHTML = `
    <div class="page-head row fade-in">
      <div>
        <h1>${esc(u.name)}</h1>
        <p class="muted">${u.verified ? '✅ Verified organisation' : '⏳ Verification pending. An admin will review your account shortly.'}</p>
      </div>
    </div>
    <div class="stats fade-in">
      ${statCard(count('requested'), 'New requests', 'amber')}
      ${statCard(count('accepted', 'scheduled'), 'Upcoming pickups', 'blue')}
      ${statCard(count('collected'), 'Awaiting confirmation')}
      ${statCard(count('received'), 'Received', 'red')}
    </div>
    <div class="section-title"><h2>Donation requests</h2><div class="chips" id="filters"></div></div>
    <div id="list" class="stack"></div>`;
  await mountDonationList('ngo', '#list', '#filters');
}

/* ===================== Admin control centre ===================== */
const ADMIN_TABS = {
  async overview() {
    const { stats: s } = await API.get('/admin/stats');
    const max = Math.max(1, ...Object.values(s.byStatus));
    $('#adminBody').innerHTML = `
      <div class="stats">
        ${statCard(s.donors, 'Registered donors')}
        ${statCard(s.ngosVerified, 'Verified NGOs', 'blue')}
        ${statCard(s.totalDonations, 'Total donations', 'amber')}
        ${statCard(s.items, 'Items donated', 'red')}
      </div>
      <div class="grid2" style="margin-top:24px">
        <div class="card">
          <h3>Donation pipeline</h3>
          ${Object.entries(s.byStatus).map(([k, v]) => `
            <div class="bar-row">
              <span>${STATUS_LABEL[k]}</span>
              <div class="bar"><i style="width:${(v / max) * 100}%"></i></div>
              <b>${v}</b>
            </div>`).join('')}
        </div>
        <div class="card">
          <h3>Key performance indicators</h3>
          <div class="kpi"><span>Repeat donor rate</span><b>${s.repeatDonorRate}%</b></div>
          <div class="kpi"><span>Avg. collection time</span><b>${s.avgCollectionHours} hrs</b></div>
          <div class="kpi"><span>Pending NGO verifications</span><b>${s.ngosPending}</b></div>
          <div class="kpi"><span>Open complaints</span><b>${s.openComplaints}</b></div>
        </div>
      </div>`;
  },

  async verify() {
    const { users } = await API.get('/admin/users');
    const ngos = users.filter((u) => u.role === 'ngo');
    $('#adminBody').innerHTML = `
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Organisation</th><th>Type</th><th>City</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${ngos.map((n) => `
            <tr>
              <td><b>${esc(n.name)}</b><br><small class="muted">${esc(n.email)}</small></td>
              <td>${esc(n.orgType)}</td>
              <td>${esc(n.city)}</td>
              <td>${n.verified ? '<span class="tag">✅ Verified</span>' : '<span class="tag warn">⏳ Pending</span>'}</td>
              <td><button class="btn btn-sm ${n.verified ? 'btn-ghost' : 'btn-primary'}" data-verify="${n.id}" data-val="${!n.verified}">${n.verified ? 'Revoke' : 'Verify'}</button></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    $('#adminBody').onclick = async (e) => {
      const b = e.target.closest('[data-verify]');
      if (!b) return;
      try {
        await API.patch(`/admin/users/${b.dataset.verify}/verify`, { verified: b.dataset.val === 'true' });
        toast('Verification updated ✅');
        ADMIN_TABS.verify();
      } catch (err) { toast(err.message, 'error'); }
    };
  },

  async users() {
    const { users } = await API.get('/admin/users');
    $('#adminBody').innerHTML = `
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>City</th><th>Joined</th></tr></thead>
          <tbody>${users.map((u) => `
            <tr>
              <td><b>${esc(u.name)}</b></td>
              <td>${esc(u.email)}</td>
              <td><span class="tag">${esc(u.role)}</span></td>
              <td>${esc(u.city) || '—'}</td>
              <td>${fmtDate(u.createdAt)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  },

  async categories() {
    const { categories } = await API.get('/admin/categories');
    $('#adminBody').innerHTML = `
      <div class="card">
        <h3>Add a category</h3>
        <form id="catForm" class="inline-form" style="margin-top:12px">
          <input name="name" placeholder="e.g. Baby essentials" required />
          <button class="btn btn-primary" type="submit">+ Add category</button>
        </form>
      </div>
      <div class="cat-grid">
        ${categories.map((c) => `
          <div class="card cat ${c.active ? '' : 'off'}">
            <b>${esc(c.name)}</b>
            <button class="btn btn-sm ${c.active ? 'btn-ghost' : 'btn-outline'}" data-toggle="${c.id}" data-val="${!c.active}">${c.active ? 'Disable' : 'Enable'}</button>
          </div>`).join('')}
      </div>`;

    $('#catForm').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await API.post('/admin/categories', { name: e.target.name.value });
        toast('Category added ✅');
        ADMIN_TABS.categories();
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#adminBody').onclick = async (e) => {
      const b = e.target.closest('[data-toggle]');
      if (!b) return;
      await API.patch(`/admin/categories/${b.dataset.toggle}`, { active: b.dataset.val === 'true' });
      ADMIN_TABS.categories();
    };
  },

  async donations() {
    const { donations } = await API.get('/donations');
    $('#adminBody').innerHTML = `
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Donor</th><th>Organisation</th><th>Items</th><th>Pickup</th><th>Status</th></tr></thead>
          <tbody>${donations.length
            ? donations.map((d) => `
              <tr>
                <td>${esc(d.donorName)}</td>
                <td>${esc(d.ngoName)}<br><small class="muted">${esc(d.ngoCity)}</small></td>
                <td>${d.items.map((i) => `${esc(i.name)} × ${i.quantity}`).join('<br>')}</td>
                <td>${fmtDate(d.pickupDate)}<br><small class="muted">${esc(d.pickupTime)}</small></td>
                <td>${badge(d.status)}</td>
              </tr>`).join('')
            : '<tr><td colspan="5" class="center muted">No donations yet</td></tr>'}
          </tbody>
        </table>
      </div>`;
  },

  async complaints() {
    const { complaints } = await API.get('/admin/complaints');
    $('#adminBody').innerHTML = complaints.length
      ? complaints.map((c) => `
        <div class="card complaint" style="margin-bottom:16px">
          <div class="row">
            <div><b>${esc(c.userName)}</b> <small class="muted">· ${fmtDateTime(c.createdAt)}</small></div>
            <span class="tag ${c.status === 'open' ? 'warn' : ''}">${c.status === 'open' ? 'Open' : 'Resolved'}</span>
          </div>
          <p class="complaint-msg">${esc(c.message)}</p>
          ${c.resolution ? `<p class="muted">Resolution: ${esc(c.resolution)}</p>` : ''}
          ${c.status === 'open' ? `<div class="complaint-actions"><button class="btn btn-sm btn-primary" data-resolve="${c.id}">Mark resolved</button></div>` : ''}
        </div>`).join('')
      : `<div class="card empty"><div class="big-emoji">🎉</div><h3>No complaints. Great work!</h3></div>`;

    $('#adminBody').onclick = async (e) => {
      const b = e.target.closest('[data-resolve]');
      if (!b) return;
      const resolution = prompt('Resolution note for the user:', 'Issue reviewed and resolved.');
      if (resolution === null) return;
      try {
        await API.patch(`/admin/complaints/${b.dataset.resolve}`, { status: 'resolved', resolution });
        toast('Complaint resolved ✅');
        ADMIN_TABS.complaints();
      } catch (err) { toast(err.message, 'error'); }
    };
  },
};

async function viewAdmin() {
  $('#app').innerHTML = `
    <div class="page-head row fade-in">
      <div>
        <h1>Admin Control Centre 🛡️</h1>
        <p class="muted">Monitor donations, verify organisations and resolve issues.</p>
      </div>
      <button class="btn btn-outline" onclick="downloadReport()">⬇ Export CSV report</button>
    </div>
    <div class="tabs" id="tabs">
      <button class="tab" data-tab="overview">📊 Overview</button>
      <button class="tab" data-tab="verify">✅ Verify NGOs</button>
      <button class="tab" data-tab="users">👥 Users</button>
      <button class="tab" data-tab="categories">🏷️ Categories</button>
      <button class="tab" data-tab="donations">📦 Donations</button>
      <button class="tab" data-tab="complaints">⚠️ Complaints</button>
    </div>
    <div id="adminBody" class="fade-in"></div>`;

  const show = (tab) => {
    document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    $('#adminBody').onclick = null;
    $('#adminBody').innerHTML = LOADER;
    ADMIN_TABS[tab]().then(() => { animateCounters($('#adminBody')); revealOnScroll(); });
  };
  $('#tabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) show(t.dataset.tab);
  });
  show('overview');
}

async function downloadReport() {
  try {
    const res = await fetch('/api/admin/report.csv', { headers: { Authorization: `Bearer ${API.token}` } });
    if (!res.ok) throw new Error('Could not export the report');
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: 'donations-report.csv' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Report downloaded 📄');
  } catch (err) {
    toast(err.message, 'error');
  }
}
