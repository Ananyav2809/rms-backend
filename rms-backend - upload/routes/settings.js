const express = require('express');
const router = express.Router();
const {
  getOrganization, updateOrganization,
  getNotificationPreferences, updateNotificationPreferences,
  getIntegrations, updateIntegration,
} = require('../controllers/settingsController');
const { verifyToken, requireRole } = require('../middleware/auth');

router.get('/organization', verifyToken, getOrganization);
router.put('/organization', verifyToken, requireRole('admin'), updateOrganization);

router.get('/notifications', verifyToken, getNotificationPreferences);
router.put('/notifications', verifyToken, updateNotificationPreferences);

router.get('/integrations', verifyToken, getIntegrations);
router.put('/integrations/:serviceName', verifyToken, updateIntegration);

module.exports = router;
