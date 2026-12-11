const router = require('express').Router();
const { db, save } = require('../db');
const { auth } = require('../middleware/auth');

router.get('/', auth(), (req, res) => {
  const list = db().notifications
    .filter((n) => n.userId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ notifications: list.slice(0, 50), unread: list.filter((n) => !n.read).length });
});

router.patch('/read-all', auth(), (req, res) => {
  db().notifications.forEach((n) => { if (n.userId === req.user.id) n.read = true; });
  save();
  res.json({ ok: true });
});

router.patch('/:id/read', auth(), (req, res) => {
  const n = db().notifications.find((x) => x.id === req.params.id && x.userId === req.user.id);
  if (n) { n.read = true; save(); }
  res.json({ ok: true });
});

module.exports = router;
