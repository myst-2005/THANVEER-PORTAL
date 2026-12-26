# jobzzoo

A mobile-friendly recruitment portal focused on Dubai, the GCC and Kerala. Recruiters can post vacancies in any location. Local mode uses Node.js 24 and SQLite. The Vercel deployment uses Turso for persistent storage.

## Open the demo

Double-click **Start Demo.cmd** on Windows or run `npm run demo` from this folder. Open [the local portal](http://127.0.0.1:3000).

Open `/admin` directly and use email `admin@example.test` and password `ThanveerDemo2026!` to explore the admin dashboard. Use **Create an account** from the login dialog to make a job seeker account, or **Post a job** to register as a recruiter. Demo vacancies in the GCC and Kerala are fictional. The demo database is stored in `data/demo.sqlite` by default.

The ready-to-use job seeker account is `demo.seeker@example.test` with password `ThanveerSeeker2026!`. Sign in through **Log in** and add a sample PDF CV in **My profile** to try submitting an application.

The pre-verified recruiter account is `demo.recruiter@example.test` with password `ThanveerRecruiter2026!`. Sign in through **Log in** to submit a demo vacancy for admin review.

## Run a clean instance

From PowerShell in this folder, set your own admin email and a unique password of at least 12 characters, then start the server.

```powershell
$env:ADMIN_EMAIL = 'your-admin@example.com'
$adminCredential = Get-Credential -UserName $env:ADMIN_EMAIL -Message 'Choose your portal admin password'
$env:ADMIN_PASSWORD = $adminCredential.GetNetworkCredential().Password
npm start
```

On first start, the app creates the admin account and opens an empty SQLite database at `data/portal.sqlite`. Subsequent starts preserve existing accounts and passwords. You can override the local bind address, port and database filename with `HOST`, `PORT` and `DB_PATH`.

## Deploy to Vercel

Import this repository in Vercel with the repository root as the project directory and Node.js 24.x as the runtime. Connect a Turso database through the Vercel Marketplace, which provides `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. In **Settings → Environment Variables**, set your production `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 12 characters. After configuring storage and credentials, deploy or redeploy the production branch. The first successful start initializes a clean database with your admin account. Existing databases retain their accounts and passwords.

You can also deploy with `vercel deploy --prod` using a signed-in Vercel CLI. The production app always uses HTTPS-only cookies and its Turso connection. PDFs are stored in the database and downloaded only through authorized routes. The Vercel upload limit is 3 MB per PDF to leave space for Base64 encoding within the function request limit. Local demo accounts, example listings, and local data files stay out of the production database.

### Password reset emails

Authenticate the sending domain and add a verified sender in Brevo. Set `BREVO_API_KEY` to a [Brevo API key](https://developers.brevo.com/docs/api-key-authentication) and `PASSWORD_RESET_FROM` to the verified sender email (for example, `accounts@jobzzoo.com`). Add the variables to Vercel’s **Production** environment and redeploy.

Job seekers and employers can request a reset email from **Forgot password?**. The link expires after 30 minutes and can be used once. The admin can issue a reset link when a user needs help. A non-demo local instance also requires `APP_ORIGIN` to match its exact public origin before it sends reset emails.

## Publishing and applications

1. A recruiter saves their company details, uploads either a passport or Emirates ID as a PDF, then uploads the company trade licence as a second PDF.
2. An admin reviews both documents under **Recruiters** and approves the account. The recruiter and admins can download the verification PDFs through the portal. Replacing a document sends the account back for review.
3. The verified recruiter submits a vacancy. The admin publishes it from **Job postings**. Admins can also enter and publish a vacancy directly.
4. A job seeker uploads a PDF CV under **My profile**, applies to a vacancy, and sees its status under **My applications**.
5. The recruiter downloads submitted CVs and updates application status from **Applicants**. Editing a recruiter vacancy returns it to review. Vacancies disappear from public search after their closing date or when closed.

## Policies and operator review

The public footer links to `/terms`, `/privacy`, and `/safety`. New accounts acknowledge the current terms at registration, and recruiters acknowledge the privacy notice before uploading verification documents. Update the policy version in `policies.mjs` when changing these notices.

The published operator is Mohammed Nazil K, Kerala, India. Review the applicable recruitment and privacy requirements, verify hosting and database locations, and document who handles reports, data requests, retention, and deletion.
