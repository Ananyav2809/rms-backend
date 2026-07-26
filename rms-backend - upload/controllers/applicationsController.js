const pool = require('../config/db');
const { createNotification } = require('./notificationsController');

// A lightweight "AI-style" match score — no external service involved.
// Compares the candidate's listed skills against the job's title +
// description and scores how much overlap there is. This is a simple
// keyword-matching heuristic, not real machine learning — good enough
// to rank candidates roughly, not a substitute for human review.
const STOPWORDS = new Set([
  'the','a','an','and','or','of','to','in','for','with','on','at','by','is',
  'are','be','as','this','that','will','you','your','we','our','it','have',
  'has','from','their','who','into','across','role','job','team','years',
  'experience','work','working','strong',
]);

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

async function computeMatchScore(candidateId, jobId) {
  const [[profile]] = await pool.query('SELECT skills FROM candidate_profiles WHERE user_id = ?', [candidateId]);
  const [[job]] = await pool.query('SELECT title, description FROM jobs WHERE id = ?', [jobId]);

  if (!profile || !profile.skills || !job) return null; // not enough info to score yet

  const skillWords = profile.skills
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (skillWords.length === 0) return null;

  const jobText = new Set(tokenize(`${job.title} ${job.description || ''}`));

  let matched = 0;
  for (const skill of skillWords) {
    const skillTokens = tokenize(skill);
    if (skillTokens.some((t) => jobText.has(t))) matched++;
  }

  const score = Math.round((matched / skillWords.length) * 100);
  return Math.min(100, Math.max(0, score));
}

const VALID_STAGES = ['Applied', 'Screened', 'Interview', 'Assessment', 'Offer', 'Hired', 'Rejected'];

// POST /api/applications
// A candidate applies to a job. The candidate_id comes from their
// login token (req.user.id) — never trusted from the request body,
// so someone can't apply "as" another user.
async function applyToJob(req, res) {
  try {
    const { job_id, source } = req.body;
    const candidate_id = req.user.id;

    if (!job_id) {
      return res.status(400).json({ error: 'job_id is required' });
    }

    // Confirm the job actually exists and is still open
    const [jobRows] = await pool.query('SELECT id, status FROM jobs WHERE id = ?', [job_id]);
    if (jobRows.length === 0) {
      return res.status(404).json({ error: 'Job not found' });
    }
    if (jobRows[0].status !== 'Active') {
      return res.status(400).json({ error: 'This job is no longer accepting applications' });
    }

    const [result] = await pool.query(
      `INSERT INTO applications (job_id, candidate_id, source) VALUES (?, ?, ?)`,
      [job_id, candidate_id, source || 'Direct']
    );

    // Log the first entry in the pipeline timeline
    await pool.query(
      `INSERT INTO application_stage_history (application_id, stage_label, changed_by)
       VALUES (?, 'Applied', ?)`,
      [result.insertId, candidate_id]
    );

    // Let the recruiter who posted this job know a new candidate applied
    const [jobDetail] = await pool.query('SELECT title, posted_by FROM jobs WHERE id = ?', [job_id]);
    if (jobDetail.length > 0) {
      await createNotification(
        jobDetail[0].posted_by,
        'application',
        'New application received',
        `A candidate applied to ${jobDetail[0].title}`
      );
    }

    // Compute a rough skill-match score in the background-ish (still
    // awaited here, but doesn't block the response logic below it)
    const score = await computeMatchScore(candidate_id, job_id);
    if (score !== null) {
      await pool.query('UPDATE applications SET ai_match_score = ? WHERE id = ?', [score, result.insertId]);
    }

    res.status(201).json({ id: result.insertId, message: 'Application submitted', ai_match_score: score });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'You have already applied to this job' });
    }
    console.error(err);
    res.status(500).json({ error: 'Failed to submit application', details: err.message });
  }
}

// GET /api/applications
// Recruiters/admins see everything (optionally filtered by job_id).
// Candidates only ever see their own applications.
async function getApplications(req, res) {
  try {
    const { job_id } = req.query;
    const isStaff = ['recruiter', 'admin'].includes(req.user.role);

    let query = `
      SELECT a.id, a.job_id, j.title AS job_title, a.candidate_id,
             u.full_name AS candidate_name, a.stage, a.source,
             a.ai_match_score, a.applied_at
      FROM applications a
      JOIN jobs j ON j.id = a.job_id
      JOIN users u ON u.id = a.candidate_id
      WHERE 1=1
    `;
    const params = [];

    if (!isStaff) {
      query += ' AND a.candidate_id = ?';
      params.push(req.user.id);
    }
    if (job_id) {
      query += ' AND a.job_id = ?';
      params.push(job_id);
    }
    query += ' ORDER BY a.applied_at DESC';

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch applications', details: err.message });
  }
}

// GET /api/applications/:id
// One application's full detail, including its stage history.
// Candidates can only view their own.
async function getApplicationById(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT a.*, j.title AS job_title, u.full_name AS candidate_name
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       JOIN users u ON u.id = a.candidate_id
       WHERE a.id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const application = rows[0];
    const isStaff = ['recruiter', 'admin'].includes(req.user.role);
    if (!isStaff && application.candidate_id !== req.user.id) {
      return res.status(403).json({ error: 'You do not have permission to view this application' });
    }

    const [history] = await pool.query(
      `SELECT id, stage_label, changed_by, occurred_at, notes
       FROM application_stage_history WHERE application_id = ? ORDER BY occurred_at ASC`,
      [req.params.id]
    );

    res.json({ ...application, stage_history: history });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch application', details: err.message });
  }
}

// PATCH /api/applications/:id/stage
// Recruiters/admins move a candidate through the pipeline.
// Every change is logged to application_stage_history for the timeline.
async function updateStage(req, res) {
  try {
    const { stage, notes } = req.body;

    if (!VALID_STAGES.includes(stage)) {
      return res.status(400).json({ error: `stage must be one of: ${VALID_STAGES.join(', ')}` });
    }

    const [result] = await pool.query('UPDATE applications SET stage = ? WHERE id = ?', [stage, req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }

    await pool.query(
      `INSERT INTO application_stage_history (application_id, stage_label, changed_by, notes)
       VALUES (?, ?, ?, ?)`,
      [req.params.id, stage, req.user.id, notes || null]
    );

    // Let the candidate know their status changed
    const [appDetail] = await pool.query(
      `SELECT a.candidate_id, j.title FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = ?`,
      [req.params.id]
    );
    if (appDetail.length > 0) {
      await createNotification(
        appDetail[0].candidate_id,
        stage === 'Offer' ? 'offer' : 'application',
        `Application update: ${stage}`,
        `Your application for ${appDetail[0].title} moved to "${stage}"`
      );
    }

    res.json({ message: `Stage updated to ${stage}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update stage', details: err.message });
  }
}

module.exports = { applyToJob, getApplications, getApplicationById, updateStage };
