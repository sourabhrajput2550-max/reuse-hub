const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { db, save, uid, now } = require('../db');
const { sign, auth, publicUser } = require('../middleware/auth');
const { notify } = require('../notify');

router.post('/register', (req, res) => {
  const {
    name, email, password, role,
    phone = '', address = '', city = '', orgType = '', description = '',
  } = req.body;

  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  if (!['donor', 'ngo'].includes(role)) {
    return res.status(400).json({ error: 'Please choose a valid account type' });
  }
  if (role === 'ngo' && (!city.trim() || !orgType)) {
    return res.status(400).json({ error: 'Organisation type and city are required' });
  }

  const store = db();
  const mail = email.trim().toLowerCase();
  if (store.users.some((u) => u.email === mail)) {
    return res.status(409).json({ error: 'This email is already registered' });
  }

  const user = {
    id: uid(), name: name.trim(), email: mail,
    password: bcrypt.hashSync(password, 10),
    role, phone, address, city, orgType, description,
    verified: role === 'donor', // NGOs need admin verification
    createdAt: now(),
  };
  store.users.push(user);
  save();

  if (role === 'ngo') {
    notify(user.id, 'Registration received', 'Our admin team will verify your organisation shortly.');
  }
  res.status(201).json({ token: sign(user), user: publicUser(user) });
});

router.post('/login', (req, res) => {
  const { email = '', password = '' } = req.body;
  const user = db().users.find((u) => u.email === email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  res.json({ token: sign(user), user: publicUser(user) });
});

router.get('/me', auth(), (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.put('/profile', auth(), (req, res) => {
  ['name', 'phone', 'address', 'city', 'description'].forEach((key) => {
    if (typeof req.body[key] === 'string') req.user[key] = req.body[key].trim();
  });
  if (!req.user.name) return res.status(400).json({ error: 'Name cannot be empty' });
  save();
  res.json({ user: publicUser(req.user) });
});

module.exports = router;
