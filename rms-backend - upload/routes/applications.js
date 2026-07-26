const express = require('express');
const router = express.Router();
const { applyToJob, getApplications, getApplicationById, updateStage } = require('../controllers/applicationsController');
const { addNote, getNotes } = require('../controllers/notesController');
const { verifyToken, requireRole } = require('../middleware/auth');

// Every route here requires login — nothing is public.
router.post('/', verifyToken, requireRole('candidate'), applyToJob);
router.get('/', verifyToken, getApplications);
router.get('/:id', verifyToken, getApplicationById);
router.patch('/:id/stage', verifyToken, requireRole('recruiter', 'admin'), updateStage);

// Notes on a specific application — recruiters, interviewers, and admins
// can leave/view them (matches the "Notes" tab on Candidate Details).
router.post('/:id/notes', verifyToken, requireRole('recruiter', 'interviewer', 'admin'), addNote);
router.get('/:id/notes', verifyToken, requireRole('recruiter', 'interviewer', 'admin'), getNotes);

module.exports = router;
