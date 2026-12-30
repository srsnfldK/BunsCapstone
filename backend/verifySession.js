const { getAuth } = require("firebase-admin/auth");

function reject(code) {
  throw Object.assign(new Error("Firebase session check failed"), { code });
}

// Match the Admin SDK's disabled and tokensValidAfterTime checks using
// accounts:lookup for the signed-in user. Never accept a signature alone.
async function verifySession(token, request = fetch) {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) reject("app/live-auth-required");
  const claims = await getAuth().verifyIdToken(token);
  const { default: config } = await import("../frontend/firebaseConfig.mjs");
  const response = await request(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(config.apiKey),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    }
  );
  const data = await response.json();
  if (!response.ok) {
    switch (data?.error?.message) {
      case "USER_DISABLED": reject("auth/user-disabled");
      case "USER_NOT_FOUND": reject("auth/user-not-found");
      case "TOKEN_EXPIRED": reject("auth/id-token-expired");
      case "INVALID_ID_TOKEN": reject("auth/invalid-id-token");
      default: reject("app/lookup-unavailable");
    }
  }

  const user = data?.users?.[0];
  if (!Array.isArray(data?.users) || data.users.length !== 1 ||
      !claims.sub || user?.localId !== claims.sub ||
      typeof user.disabled !== "boolean") {
    reject("app/invalid-lookup");
  }
  if (user.disabled) reject("auth/user-disabled");

  // Both values use epoch seconds. A refreshed token retains its original auth_time.
  if (typeof user.validSince !== "string" || !/^\d+$/.test(user.validSince) ||
      !Number.isSafeInteger(Number(user.validSince)) ||
      !Number.isSafeInteger(claims.auth_time)) {
    reject("app/invalid-lookup");
  }
  if (claims.auth_time < Number(user.validSince)) reject("auth/id-token-revoked");
  return claims;
}

module.exports = verifySession;
