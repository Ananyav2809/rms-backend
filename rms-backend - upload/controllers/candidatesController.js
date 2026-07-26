const pool = require('../config/db');

// GET /api/candidates/:id
// Staff can view any candidate's profile. A candidate can view their own.
async function getCandidateProfile(req, res) {
  try {
    const isStaff = ['recruiter', 'interviewer', 'admin'].includes(req.user.role);
    if (!isStaff && req.user.id !== parseInt(req.params.id)) {
      return res.status(403).json({ error: 'You do not have permission to view this profile' });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.location,
              cp.headline, cp.resume_url, cp.skills
       FROM users u
       LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
       WHERE u.id = ? AND u.role = 'candidate'`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Candidate not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch candidate profile', details: err.message });
  }
}

// PUT /api/candidates/me
// A candidate updates their own headline/skills/phone/location.
// Uses "INSERT ... ON DUPLICATE KEY UPDATE" so it works whether or not
// a candidate_profiles row already exists for them yet.
async function updateMyProfile(req, res) {
  try {
    const { headline, skills, phone, location } = req.body;

    await pool.query(
      'UPDATE users SET phone = COALESCE(?, phone), location = COALESCE(?, location) WHERE id = ?',
      [phone || null, location || null, req.user.id]
    );

    await pool.query(
      `INSERT INTO candidate_profiles (user_id, headline, skills)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         headline = COALESCE(VALUES(headline), headline),
         skills = COALESCE(VALUES(skills), skills)`,
      [req.user.id, headline || null, skills || null]
    );

    res.json({ message: 'Profile updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update profile', details: err.message });
  }
}

// POST /api/candidates/me/resume
// File upload handled by multer middleware before this function runs —
// by the time we get here, req.file already contains the saved file info.
async function uploadResume(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file was uploaded' });
    }

    const resumeUrl = `/uploads/${req.file.filename}`;

    await pool.query(
      `INSERT INTO candidate_profiles (user_id, resume_url)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE resume_url = VALUES(resume_url)`,
      [req.user.id, resumeUrl]
    );

    res.json({ message: 'Resume uploaded', resume_url: resumeUrl });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to upload resume', details: err.message });
  }
}

module.exports = { getCandidateProfile, updateMyProfile, uploadResume };
