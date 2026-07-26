// This is the entry point of the whole backend.
// Run it with: npm run dev

const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./config/db');
const jobsRoutes = require('./routes/jobs');
const authRoutes = require('./routes/auth');
const applicationsRoutes = require('./routes/applications');
const interviewsRoutes = require('./routes/interviews');
const notificationsRoutes = require('./routes/notifications');
const candidatesRoutes = require('./routes/candidates');
const reportsRoutes = require('./routes/reports');
const settingsRoutes = require('./routes/settings');
const usersRoutes = require('./routes/users');
const paymentsRoutes = require('./routes/payments');

const app = express();

// Lets the React app (running on a different port) talk to this server.
app.use(cors());

// Lets Express understand JSON sent from the frontend (e.g. login forms).
app.use(express.json());

// Makes uploaded resumes reachable at http://localhost:5000/uploads/<filename>
app.use('/uploads', express.static('uploads'));

// --- Test route #1: just proves the server itself is running ---
// Visit http://localhost:5000/ in your browser to check this.
app.get('/', (req, res) => {
  res.json({ message: 'RMS backend is running' });
});

// --- Test route #2: proves the server can talk to MySQL ---
// Visit http://localhost:5000/api/test-db to check this.
app.get('/api/test-db', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM departments');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database connection failed', details: err.message });
  }
});

// All job-related routes live under /api/jobs
app.use('/api/auth', authRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/applications', applicationsRoutes);
app.use('/api/interviews', interviewsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/candidates', candidatesRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/payments', paymentsRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
