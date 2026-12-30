const fs = require("node:fs");
const { getApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
require("./firebaseAdmin");

async function checkFirebase() {
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (file) {
    try {
      if (!fs.statSync(file).isFile()) throw new Error();
      fs.accessSync(file, fs.constants.R_OK);
    } catch {
      console.error("Firebase: GOOGLE_APPLICATION_CREDENTIALS is not a readable file. Check the environment and backend/.env. Relative paths start in backend/.");
      return false;
    }
  }

  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    console.warn("Firebase Auth emulator selected. Live credentials were not checked.");
    return false;
  }

  try {
    await getApp().options.credential.getAccessToken();
  } catch {
    // Never print credential errors: SDK messages can contain paths or secrets.
    console.error(file
      ? "Firebase: credential file selected but Google token acquisition failed. Check file format, credential validity and network access."
      : "Firebase: automatic Google credential lookup or token acquisition failed. Check local ADC setup and network access. No explicit credential file selected.");
    return false;
  }

  try {
    // Exercise the same user lookup required for revocation checks without listing users.
    await getAuth().getUser("pantrysync-credential-check");
  } catch (error) {
    if (error.code !== "auth/user-not-found") {
      const code = /^(auth|app)\/[a-z-]+$/.test(error.code) ? error.code : "unknown";
      console.error("Firebase: Google token acquired but Auth lookup failed.", code,
        "Check the credential identity, Firebase Auth permissions and project configuration.");
      return false;
    }
  }
  console.log("Firebase Auth lookup passed for pantrysync-62d6b.");
  return true;
}

module.exports = checkFirebase;
if (require.main === module) {
  checkFirebase().then(ok => { process.exitCode = ok ? 0 : 1; });
}
