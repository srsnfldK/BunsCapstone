const path = require("node:path");

// Use the same configuration for npm start, node backend/server.js and the CLI.
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (file) {
  process.env.GOOGLE_APPLICATION_CREDENTIALS = path.resolve(__dirname, file);
}
