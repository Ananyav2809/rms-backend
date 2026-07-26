const express = require('express');
const router = express.Router();
const { listUsers, updateUser, createUser } = require('../controllers/usersController');
const { verifyToken, requireRole } = require('../middleware/auth');

router.get('/', verifyToken, requireRole('admin'), listUsers);
router.post('/', verifyToken, requireRole('admin'), createUser);
router.patch('/:id', verifyToken, requireRole('admin'), updateUser);

module.exports = router;
