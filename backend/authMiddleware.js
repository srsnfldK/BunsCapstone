
const { getAuth } = require("firebase-admin/auth");
require("./firebaseAdmin");

// Verify that a user is logged in
async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Unauthorized. Please log in."
    });
  }

  const token = authHeader.substring(7).trim();

  if (!token) {
    return res.status(401).json({
      error: "Authentication token is missing."
    });
  }

  try {
    const decodedToken = await getAuth().verifyIdToken(token, true);

    req.user = decodedToken;
    next();
  } catch (error) {
    return res.status(401).json({
      error: "Invalid or expired authentication token."
    });
  }
}

// Only users with an admin role can access admin routes
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: "Please log in first."
    });
  }

  if (req.user.role !== "admin") {
    return res.status(403).json({
      error: "Admin access required."
    });
  }

  next();
}

// Keep existing backend imports working
module.exports = verifyToken;

// Additional middleware for admin-only routes
module.exports.requireAdmin = requireAdmin;
