const router = require('express').Router();
const { db } = require('../db');
const { publicUser } = require('../middleware/auth');

// Public: verified organisations, with optional search and type filter
router.get('/', (req, res) => {
  const q = String(req.query.q || '').toLowerCase();
  const type = req.query.type || '';
  let list = db().users.filter((u) => u.role === 'ngo' && u.verified);
  if (q) list = list.filter((u) => `${u.name} ${u.city} ${u.description}`.toLowerCase().includes(q));
  if (type) list = list.filter((u) => u.orgType === type);
  res.json({ ngos: list.map(publicUser) });
});

router.get('/categories', (req, res) => {
  res.json({ categories: db().categories.filter((c) => c.active) });
});

router.get('/impact', (req, res) => {
  const d = db();
  res.json({
    ngos: d.users.filter((u) => u.role === 'ngo' && u.verified).length,
    donors: d.users.filter((u) => u.role === 'donor').length,
    donations: d.donations.length,
    items: d.donations.reduce((sum, x) => sum + x.items.reduce((a, i) => a + i.quantity, 0), 0),
  });
});

router.get('/:id', (req, res) => {
  const ngo = db().users.find((u) => u.id === req.params.id && u.role === 'ngo' && u.verified);
  if (!ngo) return res.status(404).json({ error: 'Organisation not found' });
  res.json({ ngo: publicUser(ngo) });
});

module.exports = router;
