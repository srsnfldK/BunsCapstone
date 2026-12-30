
const { getAuth } = require("firebase-admin/auth");
require("./firebaseAdmin");

const verifySession = require("./verifySession");

async function authenticate(req, res, next, verify) {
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
    req.user = await verify(token);
  } catch (error) {
    const code = error.code;
    // Never log SDK messages, which may include credentials or token contents.
    const safeCode = /^(auth|app)\/[a-z-]+$/.test(code) ? code : "unknown";
    console.warn("Firebase verification failed:", safeCode);

    switch (code) {
      case "auth/id-token-expired":
        return res.status(401).json({
          code: "TOKEN_EXPIRED",
          error: "Session expired. Please sign in again."
        });
      case "auth/id-token-revoked":
      case "auth/user-not-found":
        return res.status(401).json({ error: "Session ended. Please sign in again." });
      case "auth/user-disabled":
        return res.status(403).json({ error: "Account disabled. Contact an administrator." });
      case "auth/argument-error":
      case "auth/invalid-argument":
      case "auth/invalid-id-token":
        return res.status(401).json({ error: "Invalid authentication token. Please sign in again." });
      default:
        return res.status(503).json({
          error: "Server could not verify your session. Please try again later."
        });
    }
  }

  next();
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

// Admin routes always use the privileged SDK lookup.
module.exports = (req, res, next) =>
  authenticate(req, res, next, token => getAuth().verifyIdToken(token, true));

module.exports.verifySession = (req, res, next) =>
  authenticate(req, res, next, verifySession);

// Additional middleware for admin-only routes
module.exports.requireAdmin = requireAdmin;
