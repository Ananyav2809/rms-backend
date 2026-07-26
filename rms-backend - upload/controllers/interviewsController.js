const pool = require('../config/db');
const { createNotification } = require('./notificationsController');

const VALID_ROUND_TYPES = ['Technical', 'Behavioral', 'Portfolio Review', 'Culture', 'Final', 'Offer'];
const VALID_STATUSES = ['upcoming', 'completed', 'cancelled'];
const VALID_RECOMMENDATIONS = ['Strong Hire', 'Hire', 'No Hire', 'Strong No Hire'];

// POST /api/interviews
// Recruiter/admin schedules an interview for a candidate's application,
// assigning a specific interviewer. Matches the "Schedule" screen.
async function scheduleInterview(req, res) {
  try {
    const { application_id, interviewer_id, round_type, scheduled_at, duration_minutes, meeting_link } = req.body;

    if (!application_id || !interviewer_id || !round_type || !scheduled_at) {
      return res.status(400).json({ error: 'application_id, interviewer_id, round_type, and scheduled_at are required' });
    }
    if (!VALID_ROUND_TYPES.includes(round_type)) {
      return res.status(400).json({ error: `round_type must be one of: ${VALID_ROUND_TYPES.join(', ')}` });
    }

    // Confirm the application exists
    const [appRows] = await pool.query('SELECT id FROM applications WHERE id = ?', [application_id]);
    if (appRows.length === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }

    // Confirm the interviewer is a real user with the interviewer role
    const [interviewerRows] = await pool.query(
      "SELECT id FROM users WHERE id = ? AND role = 'interviewer'",
      [interviewer_id]
    );
    if (interviewerRows.length === 0) {
      return res.status(400).json({ error: 'interviewer_id must belong to a user with the interviewer role' });
    }

    const [result] = await pool.query(
      `INSERT INTO interviews (application_id, interviewer_id, round_type, scheduled_at, duration_minutes, meeting_link)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [application_id, interviewer_id, round_type, scheduled_at, duration_minutes || 30, meeting_link || null]
    );

    // Move the application's stage forward and log it, so the candidate's
    // pipeline timeline reflects that an interview was scheduled.
    await pool.query('UPDATE applications SET stage = ? WHERE id = ? AND stage NOT IN (?, ?, ?)', [
      'Interview', application_id, 'Offer', 'Hired', 'Rejected',
    ]);
    await pool.query(
      `INSERT INTO application_stage_history (application_id, stage_label, changed_by, notes)
       VALUES (?, ?, ?, ?)`,
      [application_id, `${round_type} interview scheduled`, req.user.id, null]
    );

    // Notify both the interviewer and the candidate
    const [detail] = await pool.query(
      `SELECT a.candidate_id, j.title FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = ?`,
      [application_id]
    );
    if (detail.length > 0) {
      await createNotification(interviewer_id, 'interview', 'New interview assigned',
        `You've been assigned a ${round_type} interview for ${detail[0].title}`);
      await createNotification(detail[0].candidate_id, 'interview', 'Interview scheduled',
        `Your ${round_type} interview for ${detail[0].title} has been scheduled`);
    }

    res.status(201).json({ id: result.insertId, message: 'Interview scheduled' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to schedule interview', details: err.message });
  }
}

// GET /api/interviews
// Interviewers see only their own assigned interviews (matches
// "Today's Interviews" on the Interviewer Dashboard). Recruiters/admins
// see everything, optionally filtered by application_id.
async function getInterviews(req, res) {
  try {
    const { application_id } = req.query;
    const isStaff = ['recruiter', 'admin'].includes(req.user.role);

    let query = `
      SELECT i.id, i.application_id, i.interviewer_id, u.full_name AS interviewer_name,
             i.round_type, i.scheduled_at, i.duration_minutes, i.status, i.meeting_link,
             j.title AS job_title, cu.full_name AS candidate_name
      FROM interviews i
      JOIN users u ON u.id = i.interviewer_id
      JOIN applications a ON a.id = i.application_id
      JOIN jobs j ON j.id = a.job_id
      JOIN users cu ON cu.id = a.candidate_id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'interviewer') {
      query += ' AND i.interviewer_id = ?';
      params.push(req.user.id);
    } else if (!isStaff) {
      // candidates only see interviews tied to their own applications
      query += ' AND a.candidate_id = ?';
      params.push(req.user.id);
    }
    if (application_id) {
      query += ' AND i.application_id = ?';
      params.push(application_id);
    }
    query += ' ORDER BY i.scheduled_at ASC';

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch interviews', details: err.message });
  }
}

// PATCH /api/interviews/:id/status
// The assigned interviewer, or a recruiter/admin, can mark an interview
// completed or cancelled.
async function updateInterviewStatus(req, res) {
  try {
    const { status } = req.body;
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }

    const [rows] = await pool.query('SELECT interviewer_id FROM interviews WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Interview not found' });
    }

    const isStaff = ['recruiter', 'admin'].includes(req.user.role);
    const isAssignedInterviewer = rows[0].interviewer_id === req.user.id;
    if (!isStaff && !isAssignedInterviewer) {
      return res.status(403).json({ error: 'You do not have permission to update this interview' });
    }

    await pool.query('UPDATE interviews SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ message: `Interview marked ${status}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update interview status', details: err.message });
  }
}

// POST /api/interviews/:id/feedback
// Only the interviewer assigned to this interview can submit a scorecard.
async function submitFeedback(req, res) {
  try {
    const { rating, recommendation, comments } = req.body;

    if (recommendation && !VALID_RECOMMENDATIONS.includes(recommendation)) {
      return res.status(400).json({ error: `recommendation must be one of: ${VALID_RECOMMENDATIONS.join(', ')}` });
    }

    const [rows] = await pool.query('SELECT interviewer_id FROM interviews WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Interview not found' });
    }
    if (rows[0].interviewer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the assigned interviewer can submit feedback for this interview' });
    }

    const [result] = await pool.query(
      `INSERT INTO interview_feedback (interview_id, interviewer_id, rating, recommendation, comments)
       VALUES (?, ?, ?, ?, ?)`,
      [req.params.id, req.user.id, rating || null, recommendation || null, comments || null]
    );

    // Submitting feedback implies the interview happened — auto-complete it.
    await pool.query("UPDATE interviews SET status = 'completed' WHERE id = ?", [req.params.id]);

    // Let the recruiter who posted the job know feedback came in
    const [detail] = await pool.query(
      `SELECT j.posted_by, j.title FROM interviews i
       JOIN applications a ON a.id = i.application_id
       JOIN jobs j ON j.id = a.job_id
       WHERE i.id = ?`,
      [req.params.id]
    );
    if (detail.length > 0) {
      await createNotification(detail[0].posted_by, 'feedback', 'Interview feedback submitted',
        `New feedback was submitted for a ${detail[0].title} interview`);
    }

    res.status(201).json({ id: result.insertId, message: 'Feedback submitted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to submit feedback', details: err.message });
  }
}

module.exports = { scheduleInterview, getInterviews, updateInterviewStatus, submitFeedback };
