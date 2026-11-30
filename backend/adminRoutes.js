
const express = require("express");
const { getAuth } = require("firebase-admin/auth");
const verifyToken = require("./authMiddleware");
const { requireAdmin } = require("./authMiddleware");

const router = express.Router();

// Every admin endpoint requires login and admin permissions
router.use(verifyToken, requireAdmin);

// Get Firebase users
router.get("/users", async (req, res) => {
  try {
    const result = await getAuth().listUsers(1000);

    const users = result.users.map(user => ({
      uid: user.uid,
      email: user.email || "No email",
      role: user.customClaims?.role || "employee",
      disabled: user.disabled,
      emailVerified: user.emailVerified
    }));

    res.json({
      users,
      nextPageToken: result.pageToken || null
    });

  } catch (error) {
    console.error("Admin user list failed:", error.message);

    res.status(500).json({
      error: "Unable to load users."
    });
  }
});

// Assign Admin or Employee role
router.put("/users/:uid/role", async (req, res) => {
  const { role } = req.body;
  const { uid } = req.params;

  if (!["admin", "employee"].includes(role)) {
    return res.status(400).json({
      error: "Role must be admin or employee."
    });
  }

  // Prevent admins from removing their own permissions
  if (uid === req.user.uid) {
    return res.status(403).json({
      error: "You cannot change your own role."
    });
  }

  try {
    const user = await getAuth().getUser(uid);

    await getAuth().setCustomUserClaims(uid, {
      ...(user.customClaims || {}),
      role
    });

    // Revoke existing sessions so changed roles take effect
    await getAuth().revokeRefreshTokens(uid);

    res.json({
      message: "User role updated successfully."
    });

  } catch (error) {
    console.error("Role update failed:", error.message);

    res.status(500).json({
      error: "Unable to update user role."
    });
  }
});

// Enable or disable a user
router.put("/users/:uid/status", async (req, res) => {
  const { disabled } = req.body;
  const { uid } = req.params;

  if (typeof disabled !== "boolean") {
    return res.status(400).json({
      error: "Disabled must be true or false."
    });
  }

  // Prevent an admin from disabling their own account
  if (uid === req.user.uid && disabled) {
    return res.status(403).json({
      error: "You cannot disable your own account."
    });
  }

  try {
    await getAuth().updateUser(uid, { disabled });

    await getAuth().revokeRefreshTokens(uid);

    res.json({
      message: disabled
        ? "Account disabled successfully."
        : "Account enabled successfully."
    });

  } catch (error) {
    console.error("Account update failed:", error.message);

    res.status(500).json({
      error: "Unable to update account."
    });
  }
});

module.exports = router;
