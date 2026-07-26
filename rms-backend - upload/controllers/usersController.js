const pool = require('../config/db');
const bcrypt = require('bcrypt');

const VALID_ROLES = ['recruiter', 'candidate', 'interviewer', 'admin'];
const VALID_STATUSES = ['Active', 'Inactive'];

// GET /api/users
// Admin-only. Lists every user in the system — this is what makes
// admin actually different from recruiter.
async function listUsers(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT u.id, u.full_name, u.email, u.role, u.status, u.phone, u.location,
             d.name AS department, u.created_at
      FROM users u
      LEFT JOIN departments d ON d.id = u.department_id
      ORDER BY u.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch users', details: err.message });
  }
}

// PATCH /api/users/:id
// Admin-only. Can change someone's role, department, or active status.
async function updateUser(req, res) {
  try {
    const { role, department_id, status } = req.body;

    if (role && !VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }

    // Prevent an admin from accidentally locking themselves out
    if (parseInt(req.params.id) === req.user.id && status === 'Inactive') {
      return res.status(400).json({ error: 'You cannot deactivate your own account' });
    }

    const [result] = await pool.query(
      `UPDATE users SET
         role = COALESCE(?, role),
         department_id = COALESCE(?, department_id),
         status = COALESCE(?, status)
       WHERE id = ?`,
      [role || null, department_id || null, status || null, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ message: 'User updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update user', details: err.message });
  }
}

// POST /api/users
// Admin-only. This is how recruiter/interviewer/admin accounts get
// created after the very first admin exists (see authController's
// bootstrap logic for how that first admin gets created).
async function createUser(req, res) {
  try {
    const { full_name, email, password, role, department_id } = req.body;
    const VALID_ROLES = ['recruiter', 'candidate', 'interviewer', 'admin'];

    if (!full_name || !email || !password || !role) {
      return res.status(400).json({ error: 'full_name, email, password, and role are required' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, organization_id, department_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [full_name, email, password_hash, role, req.user.organization_id || 1, department_id || null]
    );

    res.status(201).json({ id: result.insertId, message: `${role} account created` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create user', details: err.message });
  }
}

module.exports = { listUsers, updateUser, createUser };
