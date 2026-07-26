const express = require('express');
const router = express.Router();
const { scheduleInterview, getInterviews, updateInterviewStatus, submitFeedback } = require('../controllers/interviewsController');
const { verifyToken, requireRole } = require('../middleware/auth');

router.post('/', verifyToken, requireRole('recruiter', 'admin'), scheduleInterview);
router.get('/', verifyToken, getInterviews);
router.patch('/:id/status', verifyToken, updateInterviewStatus);
router.post('/:id/feedback', verifyToken, requireRole('interviewer'), submitFeedback);

module.exports = router;
