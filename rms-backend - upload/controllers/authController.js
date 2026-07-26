const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
require('dotenv').config();

const VALID_ROLES = ['recruiter', 'candidate', 'interviewer', 'admin'];

// POST /api/auth/register
// Creates a new user. Password is hashed before it's ever stored —
// the real password is never saved anywhere.
async function register(req, res) {
  try {
    const { full_name, email, password, role, organization_id, department_id, phone, location } = req.body;

    if (!full_name || !email || !password) {
      return res.status(400).json({ error: 'full_name, email, and password are required' });
    }

    let finalRole = 'candidate'; // public self-registration is ALWAYS a candidate by default

    if (role && role !== 'candidate') {
      if (!VALID_ROLES.includes(role)) {
        return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
      }

      // Staff accounts (recruiter/interviewer/admin) can only self-register if
      // NO admin exists yet anywhere in the system — a one-time bootstrap so
      // someone can become the first admin. After that, only an existing
      // admin can create more staff accounts (via POST /api/users).
      const [[{ adminCount }]] = await pool.query("SELECT COUNT(*) AS adminCount FROM users WHERE role = 'admin'");
      if (adminCount > 0) {
        return res.status(403).json({
          error: 'Only an admin can create recruiter, interviewer, or admin accounts. Ask an existing admin to add you from the Manage Users page.',
        });
      }
      if (role !== 'admin') {
        return res.status(403).json({ error: 'The first account in a new system must be an admin. Recruiter/interviewer accounts are created by an admin afterward.' });
      }
      finalRole = 'admin';
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, organization_id, department_id, phone, location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [full_name, email, password_hash, finalRole, organization_id || null, department_id || null, phone || null, location || null]
    );

    res.status(201).json({ id: result.insertId, message: 'Account created successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Registration failed', details: err.message });
  }
}

// POST /api/auth/login
// Checks email + password, and if correct, issues a JWT token.
// The frontend stores this token and sends it back on future requests
// to prove who's logged in.
async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Token contains just enough info to identify the user on future requests.
    // It expires in 7 days, after which they'd need to log in again.
    const token = jwt.sign(
      { id: user.id, role: user.role, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Login failed', details: err.message });
  }
}

// GET /api/auth/me
// Lets the frontend check "who is currently logged in" — useful on
// page reload, when the token is still saved but the app doesn't
// know yet who it belongs to.
async function getMe(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT id, full_name, email, role, organization_id, department_id FROM users WHERE id = ?',
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user', details: err.message });
  }
}

// POST /api/auth/logout
// With JWT there's no server-side session to destroy — the frontend
// just deletes its stored token. This route exists mainly so the
// frontend has a consistent endpoint to call.
function logout(req, res) {
  res.json({ message: 'Logged out. Please delete the token on the client side.' });
}

module.exports = { register, login, getMe, logout };
