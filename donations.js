const router = require('express').Router();
const { db, save, uid, now } = require('../db');
const { auth, allow } = require('../middleware/auth');
const { notify } = require('../notify');

const STATUS_FLOW = {
  requested: ['accepted', 'rejected', 'cancelled'],
  accepted: ['scheduled', 'cancelled'],
  scheduled: ['collected', 'cancelled'],
  collected: ['received'],
  received: [],
  rejected: [],
  cancelled: [],
};

const ROLE_PERMISSIONS = {
  donor: ['cancelled'],
  ngo: ['accepted', 'rejected', 'scheduled', 'collected', 'received'],
  admin: ['accepted', 'rejected', 'scheduled', 'collected', 'received', 'cancelled'],
};

const NOTIFY_TEXT = {
  accepted: 'accepted your donation request',
  rejected: 'could not accept this request',
  scheduled: 'scheduled a pickup',
  collected: 'collected your donation',
  received: 'confirmed receipt. Thank you for your generosity!',
  cancelled: 'cancelled the donation request',
};

const canSee = (user, d) => user.role === 'admin' || d.donorId === user.id || d.ngoId === user.id;

function enrich(d) {
  const users = db().users;
  const donor = users.find((u) => u.id === d.donorId);
  const ngo = users.find((u) => u.id === d.ngoId);
  return {
    ...d,
    donorName: donor?.name || 'Donor',
    ngoName: ngo?.name || 'Organisation',
    ngoCity: ngo?.city || '',
  };
}

// Donor creates a donation request
router.post('/', auth(), allow('donor'), (req, res) => {
  const { ngoId, items, pickupAddress, pickupDate, pickupTime, notes } = req.body;

  if (!Array.isArray(items) || !items.length) {
    return res.status(400).json({ error: 'Add at least one item' });
  }
  if (items.some((i) => !i.category || !String(i.name || '').trim() || !(Number(i.quantity) > 0))) {
    return res.status(400).json({ error: 'Each item needs a category, a name and a quantity' });
  }
  if (!pickupAddress || !pickupDate || !pickupTime) {
    return res.status(400).json({ error: 'Pickup address, date and time are required' });
  }
  const ngo = db().users.find((u) => u.id === ngoId && u.role === 'ngo' && u.verified);
  if (!ngo) return res.status(400).json({ error: 'Please select a verified organisation' });

  const donation = {
    id: uid(),
    donorId: req.user.id,
    ngoId,
    items: items.map((i) => ({
      category: i.category,
      name: String(i.name).trim(),
      quantity: Number(i.quantity),
      condition: i.condition || 'Good',
    })),
    pickupAddress,
    pickupDate,
    pickupTime,
    notes: notes || '',
    status: 'requested',
    statusHistory: [{ status: 'requested', at: now(), by: req.user.name, note: '' }],
    createdAt: now(),
    updatedAt: now(),
    acceptedAt: null,
    receivedAt: null,
  };

  db().donations.push(donation);
  save();
  notify(ngoId, 'New donation request 📦', `${req.user.name} wants to donate ${donation.items.length} item type(s).`);
  notify(req.user.id, 'Request sent ✅', `Your request was sent to ${ngo.name}.`);
  res.status(201).json({ donation: enrich(donation) });
});

// List donations visible to the current user (filterable by status)
router.get('/', auth(), (req, res) => {
  const { status } = req.query;
  let list = db().donations.filter((d) => canSee(req.user, d));
  if (status) list = list.filter((d) => d.status === status);
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ donations: list.map(enrich) });
});

// Donor dashboard statistics
router.get('/stats', auth(), allow('donor'), (req, res) => {
  const mine = db().donations.filter((d) => d.donorId === req.user.id);
  res.json({
    stats: {
      total: mine.length,
      completed: mine.filter((d) => d.status === 'received').length,
      active: mine.filter((d) => ['requested', 'accepted', 'scheduled', 'collected'].includes(d.status)).length,
      items: mine.reduce((s, d) => s + d.items.reduce((a, i) => a + i.quantity, 0), 0),
      ngosHelped: new Set(mine.map((d) => d.ngoId)).size,
    },
  });
});

router.get('/:id', auth(), (req, res) => {
  const d = db().donations.find((x) => x.id === req.params.id);
  if (!d || !canSee(req.user, d)) return res.status(404).json({ error: 'Donation not found' });
  res.json({ donation: enrich(d) });
});

// Move a donation through its lifecycle
router.patch('/:id/status', auth(), (req, res) => {
  const { status, note = '', pickupDate, pickupTime } = req.body;
  const d = db().donations.find((x) => x.id === req.params.id);
  if (!d || !canSee(req.user, d)) return res.status(404).json({ error: 'Donation not found' });

  if (!ROLE_PERMISSIONS[req.user.role]?.includes(status)) {
    return res.status(403).json({ error: 'You cannot set this status' });
  }
  if (!STATUS_FLOW[d.status]?.includes(status)) {
    return res.status(400).json({ error: `A ${d.status} donation cannot move to ${status}` });
  }

  d.status = status;
  d.updatedAt = now();
  if (status === 'accepted') d.acceptedAt = now();
  if (status === 'received') d.receivedAt = now();
  if (pickupDate) d.pickupDate = pickupDate;
  if (pickupTime) d.pickupTime = pickupTime;
  d.statusHistory.push({ status, at: now(), by: req.user.name, note });
  save();

  const target = req.user.id === d.donorId ? d.ngoId : d.donorId;
  const when = status === 'scheduled' ? ` for ${d.pickupDate} (${d.pickupTime})` : '';
  notify(target, 'Donation update', `${req.user.name} ${NOTIFY_TEXT[status]}${when}.`);

  res.json({ donation: enrich(d) });
});

// Raise a complaint about a donation
router.post('/:id/complaint', auth(), (req, res) => {
  const message = String(req.body.message || '').trim();
  const d = db().donations.find((x) => x.id === req.params.id);
  if (!d || !canSee(req.user, d)) return res.status(404).json({ error: 'Donation not found' });
  if (message.length < 10) return res.status(400).json({ error: 'Please describe the issue (at least 10 characters)' });

  const store = db();
  const complaint = {
    id: uid(), donationId: d.id, userId: req.user.id, userName: req.user.name,
    message, status: 'open', resolution: '', createdAt: now(), updatedAt: now(),
  };
  store.complaints.push(complaint);
  save();
  store.users.filter((u) => u.role === 'admin').forEach((a) => notify(a.id, 'New complaint ⚠️', `${req.user.name} raised an issue.`));
  res.status(201).json({ complaint });
});

module.exports = router;
