const pool = require('../config/db');

// POST /api/applications/:id/notes
async function addNote(req, res) {
  try {
    const { note } = req.body;
    if (!note || !note.trim()) {
      return res.status(400).json({ error: 'note text is required' });
    }

    const [appRows] = await pool.query('SELECT id FROM applications WHERE id = ?', [req.params.id]);
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const [result] = await pool.query(
      `INSERT INTO candidate_notes (application_id, author_id, note) VALUES (?, ?, ?)`,
      [req.params.id, req.user.id, note.trim()]
    );

    res.status(201).json({ id: result.insertId, message: 'Note added' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add note', details: err.message });
  }
}

// GET /api/applications/:id/notes
async function getNotes(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT n.id, n.note, n.created_at, u.full_name AS author_name, u.role AS author_role
       FROM candidate_notes n
       JOIN users u ON u.id = n.author_id
       WHERE n.application_id = ?
       ORDER BY n.created_at DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch notes', details: err.message });
  }
}

module.exports = { addNote, getNotes };
