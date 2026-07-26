const pool = require('../config/db');

// GET /api/settings/organization
async function getOrganization(req, res) {
  try {
    const [rows] = await pool.query('SELECT * FROM organizations WHERE id = ?', [req.user.organization_id || 1]);
    if (rows.length === 0) return res.status(404).json({ error: 'Organization not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch organization', details: err.message });
  }
}

// PUT /api/settings/organization
async function updateOrganization(req, res) {
  try {
    const { company_name, industry, company_size, website, ai_scoring_enabled, auto_schedule_enabled } = req.body;
    await pool.query(
      `UPDATE organizations SET
         company_name = COALESCE(?, company_name),
         industry = COALESCE(?, industry),
         company_size = COALESCE(?, company_size),
         website = COALESCE(?, website),
         ai_scoring_enabled = COALESCE(?, ai_scoring_enabled),
         auto_schedule_enabled = COALESCE(?, auto_schedule_enabled)
       WHERE id = ?`,
      [company_name, industry, company_size, website, ai_scoring_enabled, auto_schedule_enabled, req.user.organization_id || 1]
    );
    res.json({ message: 'Organization settings updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update organization', details: err.message });
  }
}

// GET /api/settings/notifications
async function getNotificationPreferences(req, res) {
  try {
    const [rows] = await pool.query('SELECT * FROM notification_preferences WHERE user_id = ?', [req.user.id]);
    if (rows.length === 0) {
      // No row yet — return sensible defaults instead of an error
      return res.json({
        email_notifications: true, sms_notifications: false,
        new_application_alerts: true, interview_reminders: true, offer_update_alerts: true,
      });
    }
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notification preferences', details: err.message });
  }
}

// PUT /api/settings/notifications
async function updateNotificationPreferences(req, res) {
  try {
    const { email_notifications, sms_notifications, new_application_alerts, interview_reminders, offer_update_alerts } = req.body;
    await pool.query(
      `INSERT INTO notification_preferences
         (user_id, email_notifications, sms_notifications, new_application_alerts, interview_reminders, offer_update_alerts)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         email_notifications = VALUES(email_notifications),
         sms_notifications = VALUES(sms_notifications),
         new_application_alerts = VALUES(new_application_alerts),
         interview_reminders = VALUES(interview_reminders),
         offer_update_alerts = VALUES(offer_update_alerts)`,
      [req.user.id, !!email_notifications, !!sms_notifications, !!new_application_alerts, !!interview_reminders, !!offer_update_alerts]
    );
    res.json({ message: 'Notification preferences updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update notification preferences', details: err.message });
  }
}

// GET /api/settings/integrations
async function getIntegrations(req, res) {
  try {
    const [rows] = await pool.query('SELECT service_name, status, connected_at FROM integrations WHERE user_id = ?', [req.user.id]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch integrations', details: err.message });
  }
}

// PUT /api/settings/integrations/:serviceName
async function updateIntegration(req, res) {
  try {
    const { status } = req.body;
    if (!['Connected', 'Not connected'].includes(status)) {
      return res.status(400).json({ error: "status must be 'Connected' or 'Not connected'" });
    }
    await pool.query(
      `INSERT INTO integrations (user_id, service_name, status, connected_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), connected_at = VALUES(connected_at)`,
      [req.user.id, req.params.serviceName, status, status === 'Connected' ? new Date() : null]
    );
    res.json({ message: `${req.params.serviceName} is now ${status}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update integration', details: err.message });
  }
}

module.exports = {
  getOrganization, updateOrganization,
  getNotificationPreferences, updateNotificationPreferences,
  getIntegrations, updateIntegration,
};
