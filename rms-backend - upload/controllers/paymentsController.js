const pool = require('../config/db');

const JOB_POSTING_FEE = 499.00; // flat fee in INR — change this if you want a different price

// POST /api/payments/checkout
// Simulates a card payment for publishing a job. NOT connected to any
// real payment gateway — no real money moves, no external account
// needed. Basic format checks only (this is not real card validation).
// On "success", the job's payment_status flips to 'paid' and its
// status flips to 'Active' so it becomes visible to candidates.
async function checkout(req, res) {
  try {
    const { job_id, card_number, card_expiry, card_cvv, card_name } = req.body;

    if (!job_id || !card_number || !card_expiry || !card_cvv || !card_name) {
      return res.status(400).json({ error: 'job_id, card_number, card_expiry, card_cvv, and card_name are all required' });
    }

    const digitsOnly = card_number.replace(/\s/g, '');
    if (!/^\d{16}$/.test(digitsOnly)) {
      return res.status(400).json({ error: 'Card number must be 16 digits' });
    }
    if (!/^\d{2}\/\d{2}$/.test(card_expiry)) {
      return res.status(400).json({ error: 'Expiry must be in MM/YY format' });
    }
    if (!/^\d{3,4}$/.test(card_cvv)) {
      return res.status(400).json({ error: 'CVV must be 3 or 4 digits' });
    }

    // Confirm the job exists, belongs to this recruiter, and isn't already paid
    const [jobRows] = await pool.query('SELECT id, posted_by, payment_status FROM jobs WHERE id = ?', [job_id]);
    if (jobRows.length === 0) {
      return res.status(404).json({ error: 'Job not found' });
    }
    if (jobRows[0].posted_by !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You can only pay for jobs you posted' });
    }
    if (jobRows[0].payment_status === 'paid') {
      return res.status(400).json({ error: 'This job has already been paid for' });
    }

    // Simulated "decline" — the well-known test number for testing failure paths,
    // same convention real test-mode gateways use (e.g. Stripe's 4000000000000002).
    const isSimulatedDecline = digitsOnly === '4000000000000002';

    const [payment] = await pool.query(
      `INSERT INTO payments (job_id, recruiter_id, amount, currency, status, card_last4)
       VALUES (?, ?, ?, 'INR', ?, ?)`,
      [job_id, req.user.id, JOB_POSTING_FEE, isSimulatedDecline ? 'failed' : 'completed', digitsOnly.slice(-4)]
    );

    if (isSimulatedDecline) {
      return res.status(402).json({ error: 'Card was declined (simulated test failure)', payment_id: payment.insertId });
    }

    await pool.query("UPDATE jobs SET payment_status = 'paid', status = 'Active' WHERE id = ?", [job_id]);

    res.status(201).json({
      message: 'Payment successful — job is now live',
      payment_id: payment.insertId,
      amount: JOB_POSTING_FEE,
      currency: 'INR',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Payment failed', details: err.message });
  }
}

// GET /api/payments/history
// Recruiter/admin sees their own payment history.
async function getHistory(req, res) {
  try {
    const isAdmin = req.user.role === 'admin';
    const [rows] = await pool.query(
      `SELECT p.id, p.amount, p.currency, p.status, p.card_last4, p.created_at,
              j.title AS job_title
       FROM payments p
       JOIN jobs j ON j.id = p.job_id
       ${isAdmin ? '' : 'WHERE p.recruiter_id = ?'}
       ORDER BY p.created_at DESC`,
      isAdmin ? [] : [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch payment history', details: err.message });
  }
}

module.exports = { checkout, getHistory, JOB_POSTING_FEE };
