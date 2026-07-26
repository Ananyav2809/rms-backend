// A "route" file just maps a URL + method to a controller function.
// It doesn't contain logic itself — it just points to it.

const express = require('express');
const router = express.Router();
const { getAllJobs, getJobById, createJob } = require('../controllers/jobsController');
const { verifyToken, requireRole, attachUserIfPresent } = require('../middleware/auth');

router.get('/', attachUserIfPresent, getAllJobs);   // GET  /api/jobs   — public, but staff see more
router.get('/:id', getJobById);    // GET  /api/jobs/5       — anyone can view
router.post('/', verifyToken, requireRole('recruiter', 'admin'), createJob);
// POST /api/jobs — must be logged in AND be a recruiter or admin

module.exports = router;
