const { db, now } = require('./db');

// Buat notifikasi dalam aplikasi. refKey (opsional) mencegah notifikasi ganda untuk peristiwa yang sama.
function notify(userId, { title, message = '', type = 'info', link = null, refKey = null }) {
  if (!userId) return false;
  const r = db.prepare(`INSERT OR IGNORE INTO notifications(user_id,type,title,message,link,ref_key,created_at)
                        VALUES(?,?,?,?,?,?,?)`).run(userId, type, title, message, link, refKey, now());
  return r.changes > 0;
}
function notifyMany(userIds, payload) { for (const id of new Set(userIds)) notify(id, payload); }
function unreadCount(userId) {
  return db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0').get(userId).c;
}
function kaprodiIds() { return db.prepare("SELECT id FROM users WHERE role='kaprodi' AND active=1").all().map(r => r.id); }

module.exports = { notify, notifyMany, unreadCount, kaprodiIds };
