-- =========================================================
-- Recruitment Management System — MySQL Schema
-- Matches the roles/screens in the uploaded UI:
-- recruiter, candidate, interviewer, admin
-- =========================================================

CREATE DATABASE IF NOT EXISTS recruitment_system
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE recruitment_system;

-- ---------------------------------------------------------
-- ORGANIZATIONS
-- Matches Settings > General > "Organization" fields
-- (Company Name, Industry, Company Size, Website), plus the
-- AI Features toggles shown on the same tab.
-- ---------------------------------------------------------
CREATE TABLE organizations (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  company_name          VARCHAR(150) NOT NULL,
  industry              VARCHAR(100),
  company_size          VARCHAR(50),      -- e.g. "201-500 employees"
  website               VARCHAR(255),
  ai_scoring_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
  auto_schedule_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------
-- DEPARTMENTS
-- Used on Jobs ("Engineering", "Design", ...) and on Users
-- (Admin > Manage Users shows dept per staff member)
-- ---------------------------------------------------------
CREATE TABLE departments (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  organization_id INT NOT NULL DEFAULT 1,
  name          VARCHAR(100) NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_org_dept (organization_id, name)
);

-- ---------------------------------------------------------
-- USERS
-- Single table for all four roles (recruiter, candidate,
-- interviewer, admin) — matches Login/Register screens and
-- the Sidebar role switch.
-- ---------------------------------------------------------
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  full_name     VARCHAR(150) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('recruiter','candidate','interviewer','admin') NOT NULL,
  organization_id INT,           -- NULL for candidates (they're not org staff)
  phone         VARCHAR(30),
  location      VARCHAR(150),
  department_id INT,
  avatar_url    VARCHAR(255),
  status        ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                 ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (department_id) REFERENCES departments(id)
    ON DELETE SET NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE SET NULL,
  INDEX idx_users_role (role)
);

-- ---------------------------------------------------------
-- CANDIDATE PROFILES
-- Extra fields only candidates need (resume, skills, headline)
-- kept out of `users` to avoid a wide, mostly-empty table.
-- ---------------------------------------------------------
CREATE TABLE candidate_profiles (
  user_id       INT PRIMARY KEY,
  headline      VARCHAR(150),        -- e.g. "Senior Frontend Engineer"
  resume_url    VARCHAR(255),
  skills        TEXT,                -- comma-separated or JSON list
  FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- JOBS
-- Matches Job Listings table exactly (title, dept, location,
-- type, status, posted date, applicant count).
-- ---------------------------------------------------------
CREATE TABLE jobs (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  title           VARCHAR(150) NOT NULL,
  department_id   INT,
  location        VARCHAR(150),
  employment_type ENUM('Full-time','Part-time','Contract','Internship') NOT NULL,
  description     TEXT,
  status          ENUM('Active','Paused','Closed') NOT NULL DEFAULT 'Paused',
  payment_status  ENUM('unpaid','paid') NOT NULL DEFAULT 'unpaid',
  posted_by       INT NOT NULL,           -- recruiter (users.id)
  posted_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closes_at       DATETIME,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_jobs_status (status)
);

-- ---------------------------------------------------------
-- PAYMENTS
-- Simulated payment records for job posting fees. Not connected
-- to a real payment gateway — this is a self-contained simulation
-- so the app has no external dependencies or API keys to manage.
-- ---------------------------------------------------------
CREATE TABLE payments (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  job_id        INT NOT NULL,
  recruiter_id  INT NOT NULL,
  amount        DECIMAL(10,2) NOT NULL,
  currency      VARCHAR(10) NOT NULL DEFAULT 'INR',
  status        ENUM('completed','failed') NOT NULL DEFAULT 'completed',
  card_last4    VARCHAR(4),
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (recruiter_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- APPLICATIONS
-- One row per candidate applying to one job. Holds current
-- pipeline stage + AI match score shown on Candidate Details.
-- ---------------------------------------------------------
CREATE TABLE applications (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  job_id          INT NOT NULL,
  candidate_id    INT NOT NULL,
  stage           ENUM('Applied','Screened','Interview','Assessment',
                        'Offer','Hired','Rejected') NOT NULL DEFAULT 'Applied',
  source          ENUM('LinkedIn','Referral','Job Board','Direct') NOT NULL DEFAULT 'Direct',
  ai_match_score  TINYINT UNSIGNED,       -- 0–100, e.g. "92/100"
  applied_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                   ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (candidate_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_job_candidate (job_id, candidate_id),
  INDEX idx_applications_stage (stage)
);

-- ---------------------------------------------------------
-- APPLICATION STAGE HISTORY
-- Powers the vertical timeline on Candidate Details
-- ("Applied → Screened by AI → Recruiter Review → ... → Offer")
-- ---------------------------------------------------------
CREATE TABLE application_stage_history (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  application_id  INT NOT NULL,
  stage_label     VARCHAR(100) NOT NULL,   -- free text, e.g. "Screened by AI"
  changed_by      INT,                     -- users.id, NULL if system/AI
  occurred_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes           TEXT,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
);

-- ---------------------------------------------------------
-- INTERVIEWS
-- Powers the Schedule screen's weekly grid and the
-- Interviewer Dashboard's "Today's Interviews" list.
-- ---------------------------------------------------------
CREATE TABLE interviews (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  application_id  INT NOT NULL,
  interviewer_id  INT NOT NULL,
  round_type      ENUM('Technical','Behavioral','Portfolio Review',
                        'Culture','Final','Offer') NOT NULL,
  scheduled_at    DATETIME NOT NULL,
  duration_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  status          ENUM('upcoming','completed','cancelled') NOT NULL DEFAULT 'upcoming',
  meeting_link    VARCHAR(255),
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (interviewer_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_interviews_scheduled_at (scheduled_at)
);

-- ---------------------------------------------------------
-- INTERVIEW FEEDBACK
-- One interviewer's scorecard for one interview.
-- ---------------------------------------------------------
CREATE TABLE interview_feedback (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  interview_id    INT NOT NULL,
  interviewer_id  INT NOT NULL,
  rating          TINYINT UNSIGNED,      -- e.g. 1–5 stars
  recommendation  ENUM('Strong Hire','Hire','No Hire','Strong No Hire'),
  comments        TEXT,
  submitted_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (interview_id) REFERENCES interviews(id) ON DELETE CASCADE,
  FOREIGN KEY (interviewer_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- CANDIDATE NOTES
-- Powers the "Notes" tab on Candidate Details.
-- ---------------------------------------------------------
CREATE TABLE candidate_notes (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  application_id  INT NOT NULL,
  author_id       INT NOT NULL,          -- recruiter/interviewer/admin
  note            TEXT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- NOTIFICATIONS
-- Matches the Notifications screen exactly (type, title,
-- body, read/unread, relative time).
-- ---------------------------------------------------------
CREATE TABLE notifications (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  type        ENUM('interview','application','offer','feedback','system') NOT NULL,
  title       VARCHAR(150) NOT NULL,
  body        VARCHAR(255) NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_user_unread (user_id, is_read)
);

-- ---------------------------------------------------------
-- INTEGRATIONS
-- Matches Settings screen ("Google Calendar — Connected",
-- "LinkedIn Recruiter — Not connected", etc.)
-- ---------------------------------------------------------
CREATE TABLE integrations (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  service_name  VARCHAR(100) NOT NULL,   -- "Google Calendar", "Slack", ...
  status        ENUM('Connected','Not connected') NOT NULL DEFAULT 'Not connected',
  connected_at  DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_user_service (user_id, service_name)
);

-- ---------------------------------------------------------
-- NOTIFICATION PREFERENCES
-- Matches Settings > Notifications tab: five separate
-- per-user toggles, not one global switch.
-- ---------------------------------------------------------
CREATE TABLE notification_preferences (
  user_id                  INT PRIMARY KEY,
  email_notifications      BOOLEAN NOT NULL DEFAULT TRUE,
  sms_notifications        BOOLEAN NOT NULL DEFAULT FALSE,
  new_application_alerts   BOOLEAN NOT NULL DEFAULT TRUE,
  interview_reminders      BOOLEAN NOT NULL DEFAULT TRUE,
  offer_update_alerts      BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- AUTH SUPPORT
-- Not shown directly in the UI, but required by any real
-- Login/Register flow and the "Security" tab in Settings.
-- ---------------------------------------------------------
CREATE TABLE refresh_tokens (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  DATETIME NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE password_reset_tokens (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  DATETIME NOT NULL,
  used        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- =========================================================
-- SEED DATA (optional) — small starter set so the frontend
-- has something real to render immediately.
-- =========================================================
INSERT INTO organizations (company_name, industry, company_size, website)
VALUES ('Acme Corporation', 'Technology', '201-500 employees', 'https://acme.com');

INSERT INTO departments (organization_id, name) VALUES
  (1,'Engineering'), (1,'Design'), (1,'Data'), (1,'Infrastructure'),
  (1,'Product'), (1,'AI'), (1,'HR'), (1,'Sales');
