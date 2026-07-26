# RMS Backend — Complete Reference

## Setup
```
npm install
```
Copy `.env.example` to `.env`, fill in your real MySQL password and a
random JWT_SECRET, then:
```
npm run dev
```

If this is a fresh database:
```
mysql -u root -p < schema.sql
```

If you're upgrading an EXISTING database that predates the payments
feature, run this once instead of reloading the whole schema:
```sql
ALTER TABLE jobs ADD COLUMN payment_status ENUM('unpaid','paid') NOT NULL DEFAULT 'unpaid' AFTER status;

CREATE TABLE payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_id INT NOT NULL,
  recruiter_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  status ENUM('completed','failed') NOT NULL DEFAULT 'completed',
  card_last4 VARCHAR(4),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (recruiter_id) REFERENCES users(id) ON DELETE CASCADE
);
```

## Role registration policy
Public `/api/auth/register` only ever creates **candidate** accounts.
Recruiter/interviewer/admin accounts must be created by an existing
admin via `POST /api/users`. Exception: if the database has **zero**
admins, the next registration can bootstrap the first admin account —
after that, this path locks itself.

## Full route list

### Auth (`/api/auth`)
- `POST /register` — public, always creates a candidate (see policy above)
- `POST /login` — returns JWT + user info
- `GET /me` — who am I (requires token)
- `POST /logout` — symbolic; frontend deletes its token

### Users (`/api/users`) — admin only
- `GET /` — list every user
- `POST /` — create a recruiter/interviewer/admin account
- `PATCH /:id` — change someone's role, department, or status (can't deactivate yourself)

### Jobs (`/api/jobs`)
- `GET /` — public/candidates see only Active + paid jobs; staff see everything including their own unpaid drafts
- `GET /:id` — one job
- `POST /` — recruiter/admin creates a job **draft** (starts Paused + unpaid — see Payments below)

### Payments (`/api/payments`) — SIMULATED, not a real gateway
- `POST /checkout` — pay the job posting fee (₹499 flat). Test card `4242 4242 4242 4242` succeeds; `4000 0000 0000 0002` simulates a decline. On success, the job flips to `Active` + `paid` and becomes publicly visible.
- `GET /history` — recruiter's own payment history (admin sees everyone's)

### Applications (`/api/applications`)
- `POST /` — candidate applies (also auto-computes a skill-match score — see below)
- `GET /` — candidates see their own; staff see all; `?job_id=` filters
- `GET /:id` — one application + full stage history
- `PATCH /:id/stage` — move pipeline stage (recruiter/admin)
- `POST /:id/notes`, `GET /:id/notes` — candidate notes (staff only)

### Interviews (`/api/interviews`)
- `POST /` — schedule (recruiter/admin)
- `GET /` — role-filtered list
- `PATCH /:id/status` — mark completed/cancelled
- `POST /:id/feedback` — only the assigned interviewer

### Notifications (`/api/notifications`)
- `GET /`, `PATCH /:id/read`, `PATCH /read-all`
- Auto-created on: new application, stage change, interview scheduled, feedback submitted

### Candidates (`/api/candidates`)
- `GET /:id` — view profile
- `PUT /me` — update own headline/skills/phone/location
- `POST /me/resume` — upload resume (PDF/DOC/DOCX, 5MB max, multipart/form-data field `resume`)

### Reports (`/api/reports`) — recruiter/admin only
- `GET /overview` — pipeline conversion, source breakdown, hires by department, monthly trend

### Settings (`/api/settings`)
- `GET/PUT /organization`, `GET/PUT /notifications`, `GET/PUT /integrations/:serviceName`

## Skill-match scoring (simple, not real ML)
When a candidate applies, their `candidate_profiles.skills` (comma-separated)
is compared against the job's title + description using basic keyword
overlap. Stored in `applications.ai_match_score` (0–100). This only
produces a meaningful score if the candidate has filled in their Skills
field and the job description is reasonably detailed — a one-line
description won't match anything, which is expected.

## What's still NOT built
- Real payment gateway (this is intentionally simulated — see Payments above)
- Password reset flow (table exists, no routes)
- Refresh tokens (login gives a flat 7-day JWT, no renewal)
- Automated tests — everything was verified with manual requests during development

## Testing routes that need a token
```
Authorization: Bearer <token>
```
Get a token from `/api/auth/login`.
