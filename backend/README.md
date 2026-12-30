

\# PantrySync Backend



This is the initial Node.js backend for PantrySync, developed by Team Buns.



\## Technologies

\- Node.js

\- Express.js

\- MySQL (planned integration)



\## Current Features

\- Basic Express server

\- GET endpoint to view ingredients

\- POST endpoint to add ingredients

\- Basic ingredient validation

\- Sample bakery inventory data



\## Running the Backend



1\. Install Node.js.

2\. Open a terminal in the backend folder.

3\. Run `npm install`.

4\. Run `node server.js`.

5\. Visit http://localhost:3000/ingredients



\## API Endpoints



GET / - Check if the backend is running.



GET /ingredients - View all ingredients.



POST /ingredients - Add a new ingredient.



Example POST request body:



{

&#x20; "name": "Butter",

&#x20; "quantity": 15,

&#x20; "unit": "lbs"

}



\## Future Development



The backend currently uses temporary sample data. Future updates will connect it to the MySQL database, add user authentication, and integrate the React frontend.




## Inventory and recipe development

With MySQL configured, run `npm start` in backend and sign into PantrySync. No service account, gcloud login or additional hosting is needed for these routes. Each protected request verifies the signed token and checks the same user with Firebase accounts:lookup. Missing account status or revocation time, a failed lookup, or an offline connection blocks access. This uses Firebase Auth API quota.

## Optional Admin Dashboard credential check

Only account management requires Firebase Admin credentials. The following diagnostic checks that privileged access, so it can fail on an inventory-only workstation.

From the repository root, run `node backend/checkFirebase.js` after installing backend
dependencies. From this folder, run `npm run check:firebase`. The check needs no MySQL
connection. It tests Google token acquisition and a Firebase Auth user lookup without
printing tokens, user details or credential paths.

- The server reads `backend/.env` even when started from the repository root.
  Existing process environment variables take precedence. Relative credential
  paths resolve from this folder. Prefer an absolute path outside the repository.
- If a credential file is unreadable, check the path and file permissions. Remove
  stale GOOGLE_APPLICATION_CREDENTIALS overrides if using local Google ADC.
- If Google token acquisition fails, check local credentials and connectivity.
  For user ADC, follow [Firebase's desktop OAuth client instructions](https://firebase.google.com/docs/admin/setup#test-with-gcloud-end-user-credentials).
  A PantrySync login alone does not configure the backend.
- If token acquisition succeeds but lookup fails, verify the identity used by
  the backend has firebaseauth.users.get on pantrysync-62d6b.
- Restart the backend after changes. Share only the diagnostic status line.
  Never commit or send credential files, tokens or environment contents.
