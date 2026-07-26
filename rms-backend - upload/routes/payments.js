const express = require('express');
const router = express.Router();
const { checkout, getHistory } = require('../controllers/paymentsController');
const { verifyToken, requireRole } = require('../middleware/auth');

router.post('/checkout', verifyToken, requireRole('recruiter', 'admin'), checkout);
router.get('/history', verifyToken, requireRole('recruiter', 'admin'), getHistory);

module.exports = router;
