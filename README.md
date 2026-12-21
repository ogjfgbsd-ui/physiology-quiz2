# General Physiology MCQ Part 2 — Online

This project converts the supplied HTML quiz into a server-backed app. Student accounts use **name + unique student code + password**. Answers and the wrong-answer list are saved in PostgreSQL and follow the student across devices. An admin account can view student progress and each student's saved answer map.

## Requirements
- Node.js 20+
- PostgreSQL database
- HTTPS hosting for production

## Deploy
1. Create a PostgreSQL database (for example, on a managed PostgreSQL provider).
2. Deploy this folder as a Node web service on a host that supports Node.js.
3. Set the environment variables from `.env.example` in the host dashboard:
   - `DATABASE_URL`
   - `SESSION_SECRET` (generate a unique random value)
   - `ADMIN_CODE`
   - `ADMIN_PASSWORD`
   - `ADMIN_NAME` (optional)
   - `NODE_ENV=production`
4. Build/start command: `npm install` then `npm start`.
5. Open the deployed HTTPS address. Students create accounts from the login screen. Admin logs in using `ADMIN_CODE` and `ADMIN_PASSWORD`; admin is sent to `/admin.html`.

The database tables are created automatically on first startup. Keep database credentials and session secrets private. Do not commit `.env` or share admin credentials. Use a strong admin password and only distribute student codes to the intended students.

## Notes
- The quiz question bank remains the supplied question set and retains its existing quiz behavior.
- Student progress is stored server-side, not in browser localStorage.
- The admin view is protected by server-side role checks.
- The current version allows student self-registration; the unique code prevents duplicate accounts. For a closed class roster, registration should be changed to invitation-only before public use.
- This source package is deployable, but it is **not yet a live website**. A hosting account and database must be configured by the owner before a public URL exists.
