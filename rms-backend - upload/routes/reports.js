const express = require('express');
const router = express.Router();
const { getOverview } = require('../controllers/reportsController');
const { verifyToken, requireRole } = require('../middleware/auth');

router.get('/overview', verifyToken, requireRole('recruiter', 'admin'), getOverview);

module.exports = router;
