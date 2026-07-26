const express = require('express');
const router = express.Router();
const { getCandidateProfile, updateMyProfile, uploadResume } = require('../controllers/candidatesController');
const { verifyToken, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');

// IMPORTANT: specific routes like /me must come BEFORE /:id,
// otherwise Express would think "me" is an :id value.
router.put('/me', verifyToken, requireRole('candidate'), updateMyProfile);
router.post('/me/resume', verifyToken, requireRole('candidate'), upload.single('resume'), uploadResume);
router.get('/:id', verifyToken, getCandidateProfile);

module.exports = router;
