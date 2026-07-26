// This file provides two "middleware" functions — code that runs
// BEFORE a route's main logic, to check something first.

const jwt = require('jsonwebtoken');
require('dotenv').config();

// Checks that a valid login token was sent with the request.
// Used on any route that should only work for logged-in users.
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization']; // looks like: "Bearer eyJhbGciOi..."

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided. Include an Authorization header: Bearer <token>' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // now every later function can read req.user.id and req.user.role
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Checks that the logged-in user has one of the allowed roles.
// Usage: requireRole('recruiter', 'admin')
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }
    next();
  };
}

// Same idea as verifyToken, but doesn't reject the request if there's
// no token — it just leaves req.user unset. Useful for routes like
// "list jobs" that work for anyone, but should show extra/different
// results to logged-in staff.
function attachUserIfPresent(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      // invalid/expired token on an optional route — just proceed as a guest
    }
  }
  next();
}

module.exports = { verifyToken, requireRole, attachUserIfPresent };
