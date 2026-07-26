const pool = require('../config/db');

const VALID_TYPES = ['interview', 'application', 'offer', 'feedback', 'system'];

// Not a route — a plain function other controllers call internally
// whenever something notification-worthy happens (new application,
// interview scheduled, etc). Keeps that logic in one place.
async function createNotification(user_id, type, title, body) {
  if (!VALID_TYPES.includes(type)) type = 'system';
  await pool.query(
    `INSERT INTO notifications (user_id, type, title, body) VALUES (?, ?, ?, ?)`,
    [user_id, type, title, body]
  );
}

// GET /api/notifications
// Always scoped to the logged-in user — nobody can see anyone else's.
async function getNotifications(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT id, type, title, body, is_read, created_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch notifications', details: err.message });
  }
}

// PATCH /api/notifications/:id/read
async function markAsRead(req, res) {
  try {
    const [result] = await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json({ message: 'Marked as read' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update notification', details: err.message });
  }
}

// PATCH /api/notifications/read-all
async function markAllAsRead(req, res) {
  try {
    await pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = ?', [req.user.id]);
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update notifications', details: err.message });
  }
}

module.exports = { createNotification, getNotifications, markAsRead, markAllAsRead };
