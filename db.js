const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const DB_FILE = path.join(__dirname, '..', 'data', 'db.json');
let store = null;

function db() {
  if (store) return store;
  try {
    store = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    store = { users: [], categories: [], donations: [], complaints: [], notifications: [] };
  }
  return store;
}

function save() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function ensureSeeded() {
  const d = db();
  if (d.users.length) return;

  const hash = (p) => bcrypt.hashSync(p, 10);
  const categoryNames = [
    'Clothes - Men', 'Clothes - Women', 'Clothes - Kids', 'Footwear',
    'Blankets & Bedding', 'Kitchenware', 'Furniture', 'Books & Stationery',
    'Toys', 'Electronics (Working)',
  ];
  d.categories = categoryNames.map((name) => ({ id: uid(), name, active: true }));

  d.users = [
    { id: uid(), name: 'Platform Admin', email: 'admin@donate.local', password: hash('admin123'), role: 'admin', verified: true, createdAt: now() },
    { id: uid(), name: 'Asha Verma', email: 'donor@donate.local', password: hash('password123'), role: 'donor', phone: '9876543210', address: 'Sector 15, Noida', city: 'Noida', description: '', verified: true, createdAt: now() },
    { id: uid(), name: 'Hope Orphanage Trust', email: 'ngo@donate.local', password: hash('password123'), role: 'ngo', orgType: 'Orphanage', city: 'Delhi', description: 'Caring for over 60 children with food, clothing and education.', phone: '9123456780', address: 'Vasant Kunj, Delhi', verified: true, createdAt: now() },
    { id: uid(), name: 'Helping Hands NGO', email: 'helpinghands@donate.local', password: hash('password123'), role: 'ngo', orgType: 'NGO', city: 'Gurugram', description: 'Supporting low-income families with winter clothing and household essentials.', phone: '9123456781', address: 'Sector 29, Gurugram', verified: true, createdAt: now() },
    { id: uid(), name: 'Sunrise Shelter Home', email: 'sunrise@donate.local', password: hash('password123'), role: 'ngo', orgType: 'Shelter', city: 'Faridabad', description: 'Temporary shelter for homeless families and elderly individuals.', phone: '9123456782', address: 'Sector 16, Faridabad', verified: false, createdAt: now() },
  ];
  save();
}

module.exports = { db, save, uid, now, ensureSeeded };
