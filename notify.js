const { db, save, uid, now } = require('./db');

function notify(userId, title, message) {
  db().notifications.push({ id: uid(), userId, title, message, read: false, createdAt: now() });
  save();
}

module.exports = { notify };
