// A "controller" holds the actual logic for what happens when a
// route is called — talking to the database and deciding what to
// send back. Routes just point to these functions.

const pool = require('../config/db');

// GET /api/jobs
// Returns jobs, newest first, with department name and a live
// applicant count. Candidates/public only see jobs that are Active
// AND paid for. Recruiters/admins see everything, including their
// own unpublished (unpaid) drafts.
async function getAllJobs(req, res) {
  try {
    const isStaff = req.user && ['recruiter', 'admin'].includes(req.user.role);

    const [rows] = await pool.query(`
      SELECT
        j.id,
        j.title,
        d.name AS department,
        j.location,
        j.employment_type,
        j.status,
        j.payment_status,
        j.posted_by,
        j.posted_at,
        COUNT(a.id) AS applicant_count
      FROM jobs j
      LEFT JOIN departments d ON d.id = j.department_id
      LEFT JOIN applications a ON a.job_id = j.id
      ${isStaff ? '' : "WHERE j.status = 'Active' AND j.payment_status = 'paid'"}
      GROUP BY j.id, d.name
      ORDER BY j.posted_at DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch jobs', details: err.message });
  }
}

// GET /api/jobs/:id
// Returns one specific job by its id.
async function getJobById(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT j.*, d.name AS department
       FROM jobs j
       LEFT JOIN departments d ON d.id = j.department_id
       WHERE j.id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Job not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch job', details: err.message });
  }
}

// POST /api/jobs
// Creates a new job posting. Matches the "Post New Job" button in the UI.
async function createJob(req, res) {
  try {
    const { title, department_id, location, employment_type, description, posted_by } = req.body;

    if (!title || !employment_type || !posted_by) {
      return res.status(400).json({ error: 'title, employment_type, and posted_by are required' });
    }

    const [result] = await pool.query(
      `INSERT INTO jobs (title, department_id, location, employment_type, description, posted_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [title, department_id || null, location || null, employment_type, description || null, posted_by]
    );

    // New jobs start as Paused/unpaid — they only go live once the
    // posting fee is paid via POST /api/payments/checkout.
    res.status(201).json({
      id: result.insertId,
      message: 'Job draft created. Complete payment to publish it.',
      payment_required: true,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create job', details: err.message });
  }
}

module.exports = { getAllJobs, getJobById, createJob };
