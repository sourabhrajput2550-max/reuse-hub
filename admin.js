const router = require('express').Router();
const { db, save, uid, now } = require('../db');
const { auth, allow, publicUser } = require('../middleware/auth');
const { notify } = require('../notify');

router.use(auth(), allow('admin'));

const STATUSES = ['requested', 'accepted', 'scheduled', 'collected', 'received', 'rejected', 'cancelled'];
const hoursBetween = (a, b) => (new Date(b) - new Date(a)) / 36e5;

// KPIs and dashboard figures
router.get('/stats', (req, res) => {
  const { users, donations, complaints } = db();
  const donors = users.filter((u) => u.role === 'donor');
  const ngos = users.filter((u) => u.role === 'ngo');

  const perDonor = {};
  donations.forEach((d) => { perDonor[d.donorId] = (perDonor[d.donorId] || 0) + 1; });
  const donorsWhoGave = Object.keys(perDonor).length;
  const repeat = Object.values(perDonor).filter((c) => c > 1).length;

  const finished = donations.filter((d) => d.acceptedAt && d.receivedAt);
  const avg = finished.length
    ? finished.reduce((s, d) => s + hoursBetween(d.acceptedAt, d.receivedAt), 0) / finished.length
    : 0;

  res.json({
    stats: {
      donors: donors.length,
      ngosVerified: ngos.filter((n) => n.verified).length,
      ngosPending: ngos.filter((n) => !n.verified).length,
      totalDonations: donations.length,
      items: donations.reduce((s, d) => s + d.items.reduce((a, i) => a + i.quantity, 0), 0),
      byStatus: Object.fromEntries(STATUSES.map((s) => [s, donations.filter((d) => d.status === s).length])),
      repeatDonorRate: donorsWhoGave ? Math.round((repeat / donorsWhoGave) * 100) : 0,
      avgCollectionHours: Math.round(avg * 10) / 10,
      openComplaints: complaints.filter((c) => c.status === 'open').length,
    },
  });
});

router.get('/users', (req, res) => {
  res.json({ users: db().users.map(publicUser) });
});

router.patch('/users/:id/verify', (req, res) => {
  const u = db().users.find((x) => x.id === req.params.id && x.role === 'ngo');
  if (!u) return res.status(404).json({ error: 'Organisation not found' });
  u.verified = Boolean(req.body.verified);
  save();
  notify(
    u.id,
    u.verified ? 'Account verified ✅' : 'Verification revoked',
    u.verified ? 'Your organisation is now visible to donors.' : 'Please contact the admin team for details.'
  );
  res.json({ user: publicUser(u) });
});

router.get('/categories', (req, res) => {
  res.json({ categories: db().categories });
});

router.post('/categories', (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required' });
  const store = db();
  if (store.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ error: 'This category already exists' });
  }
  const category = { id: uid(), name, active: true };
  store.categories.push(category);
  save();
  res.status(201).json({ category });
});

router.patch('/categories/:id', (req, res) => {
  const cat = db().categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ error: 'Category not found' });
  if (typeof req.body.active === 'boolean') cat.active = req.body.active;
  save();
  res.json({ category: cat });
});

router.get('/complaints', (req, res) => {
  const list = [...db().complaints].sort((a, b) => {
    const openA = a.status === 'open' ? 0 : 1;
    const openB = b.status === 'open' ? 0 : 1;
    return openA - openB || new Date(b.createdAt) - new Date(a.createdAt);
  });
  res.json({ complaints: list });
});

router.patch('/complaints/:id', (req, res) => {
  const c = db().complaints.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Complaint not found' });
  c.status = req.body.status === 'open' ? 'open' : 'resolved';
  c.resolution = req.body.resolution ?? c.resolution;
  c.updatedAt = now();
  save();
  notify(c.userId, 'Complaint update', `Your complaint has been marked as ${c.status}.`);
  res.json({ complaint: c });
});

// CSV export of all donations
router.get('/report.csv', (req, res) => {
  const { donations, users } = db();
  const rows = [['Donation ID', 'Donor', 'Organisation', 'City', 'Items', 'Total Quantity', 'Status', 'Pickup Date', 'Created At', 'Received At']];
  donations.forEach((d) => {
    const donor = users.find((u) => u.id === d.donorId);
    const ngo = users.find((u) => u.id === d.ngoId);
    rows.push([
      d.id, donor?.name || '', ngo?.name || '', ngo?.city || '',
      d.items.map((i) => i.name).join('; '),
      d.items.reduce((s, i) => s + i.quantity, 0),
      d.status, d.pickupDate, d.createdAt, d.receivedAt || '',
    ]);
  });
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="donations-report.csv"');
  res.send(csv);
});

module.exports = router;
