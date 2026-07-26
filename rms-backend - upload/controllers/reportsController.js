const pool = require('../config/db');

// GET /api/reports/overview
// One combined endpoint returning everything the Reports screen needs:
// pipeline conversion, hires by department, applications by source,
// and a simple monthly hires trend. Staff-only.
async function getOverview(req, res) {
  try {
    // How many applications are sitting in each pipeline stage right now
    const [pipelineConversion] = await pool.query(`
      SELECT stage, COUNT(*) AS count FROM applications GROUP BY stage
    `);

    // Where hires are coming from (LinkedIn, Referral, etc.)
    const [sourceBreakdown] = await pool.query(`
      SELECT source, COUNT(*) AS count FROM applications GROUP BY source
    `);

    // Hires per department
    const [hiresByDepartment] = await pool.query(`
      SELECT d.name AS department, COUNT(*) AS hires
      FROM applications a
      JOIN jobs j ON j.id = a.job_id
      JOIN departments d ON d.id = j.department_id
      WHERE a.stage = 'Hired'
      GROUP BY d.name
    `);

    // Applications received vs hires made, grouped by month
    const [monthlyTrend] = await pool.query(`
      SELECT
        DATE_FORMAT(applied_at, '%Y-%m') AS month,
        COUNT(*) AS applications,
        SUM(CASE WHEN stage = 'Hired' THEN 1 ELSE 0 END) AS hires
      FROM applications
      GROUP BY DATE_FORMAT(applied_at, '%Y-%m')
      ORDER BY month ASC
    `);

    // A few simple headline numbers
    const [[{ totalJobs }]] = await pool.query(`SELECT COUNT(*) AS totalJobs FROM jobs WHERE status = 'Active'`);
    const [[{ totalApplications }]] = await pool.query(`SELECT COUNT(*) AS totalApplications FROM applications`);
    const [[{ totalHires }]] = await pool.query(`SELECT COUNT(*) AS totalHires FROM applications WHERE stage = 'Hired'`);

    res.json({
      summary: { totalJobs, totalApplications, totalHires },
      pipelineConversion,
      sourceBreakdown,
      hiresByDepartment,
      monthlyTrend,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate report', details: err.message });
  }
}

module.exports = { getOverview };
