const { initializeApp, applicationDefault } = require("firebase-admin/app");

initializeApp({
  credential: applicationDefault(),
  projectId: "pantrysync-71661"
});

console.log("Firebase Admin initialized successfully!");