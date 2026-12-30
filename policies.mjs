export const policyVersion = '3';
const operator = 'Mohammed Nazil K, Kerala, India';
const contact = 'muhammednazilmyst@gmail.com';
const contactLink = `<a href="mailto:${contact}">${contact}</a>`;

const pages = {
  '/terms': ['Terms and Conditions', `
    <p>jobzzoo is operated by ${operator}. The service is limited to listing jobs and forwarding applications to the employers that posted them.</p>
    <h2>Using jobzzoo</h2>
    <p>You must be at least 18 to create an account. Use accurate information, keep your password private, and only upload documents you are authorised to share. You can browse vacancies without signing in.</p>
    <h2>Job seekers</h2>
    <p>Applying through jobzzoo is free. When you apply, the employer receives your application details, email address, and the CV submitted with that application. Employers make hiring decisions. A listing, application, or verification badge does not guarantee a job, work permit, or visa.</p>
    <h2>Employers</h2>
    <p>Publish genuine vacancies with accurate terms and comply with the employment, work authorisation, and data protection rules that apply to you. Do not ask applicants to pay to apply or advance in the hiring process. Use applicant information to handle the vacancy they applied for and protect it from unauthorised access.</p>
    <h2>Moderation and reports</h2>
    <p>jobzzoo may review, remove, or restrict misleading listings, scams, misuse of applicant information, or accounts that violate these terms. To report a problem or dispute an account decision, contact ${contactLink}.</p>
    <h2>Changes and rights</h2>
    <p>Material updates will be identified by a new version of these terms. These terms do not limit any rights that cannot be waived under applicable law.</p>
  `],
  '/privacy': ['Privacy Notice', `
    <p>jobzzoo is operated by ${operator}. It lists jobs and forwards applications to the employers that posted them. Applicants pay no fee to apply.</p>
    <p>This notice describes the information jobzzoo handles when you browse, register, post a job, or apply.</p>
    <h2>Information collected and why</h2>
    <ul>
      <li>Account information, including your name, email address, role, and a password hash, lets you sign in and use the appropriate tools.</li>
      <li>Job seekers can add their phone number, qualifications, skills, experience, and a CV. jobzzoo uses those details to maintain the profile and deliver applications.</li>
      <li>Employers provide company details, a passport or Emirates ID PDF, and a trade licence PDF. jobzzoo uses these documents to review the employer account.</li>
      <li>Session data and security records support sign-in, abuse prevention, and troubleshooting.</li>
    </ul>
    <h2>Who can access the information</h2>
    <p>When you apply, the relevant employer can view your application details and access the CV you submitted. Authorised jobzzoo admins can view CVs on job seeker profiles and applications. The recruiter who uploaded verification documents and authorised jobzzoo admins can access those documents through the portal. Employers may keep their own copies of applications and CVs under their own privacy obligations.</p>
    <p>jobzzoo uses Vercel for hosting and Turso for database storage. Hosting and database processing may occur outside your country. The pages also load fonts from Google Fonts.</p>
    <p>When automatic password reset emails are available and you request one, jobzzoo uses Brevo to deliver the reset link to your account email address.</p>
    <h2>Cookies and retention</h2>
    <p>Eligible public job listings may display Google AdSense advertisements. Google and its partners may use cookies or similar technologies to serve and measure these ads. Learn more about <a href="https://policies.google.com/technologies/partner-sites">how Google uses information from sites that use its services</a>.</p>
    <p>jobzzoo uses an essential session cookie to keep you signed in. Account, application, and verification records are kept for the operation of the service and may be kept to resolve disputes or meet legal obligations. Replacing a recruiter verification PDF removes its previous copy from the portal’s active records. An earlier CV can remain attached to an earlier application.</p>
    <h2>Privacy requests</h2>
    <p>To request access, correction, or deletion, or to raise a privacy complaint, email ${contactLink}. Include the email address associated with your account. We may need to confirm your identity before acting. Please do not email passwords or identity documents.</p>
  `],
  '/safety': ['Safety and reporting', `
    <p>Applying through jobzzoo is free. Report any listing that asks you to pay to apply, interview, or receive a job offer.</p>
    <h2>Before applying</h2>
    <ul>
      <li>Check the employer’s official website and contact details.</li>
      <li>Use the application form for your CV. Keep passwords, bank details, and one-time codes private.</li>
      <li>Only use the employer verification area to upload identity documents for jobzzoo’s review.</li>
    </ul>
    <h2>Report a listing</h2>
    <p>Email ${contactLink} with the job title, employer name, and what happened. Please leave identity documents and other sensitive information out of the report.</p>
  `]
};

export function policyPage(path) {
  const page = pages[path];
  if (!page) return null;
  const [title, body] = page;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | jobzzoo</title>
  <link rel="icon" href="/favicon.ico" type="image/x-icon">
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <header class="header"><div class="wrap policy-header">
    <a class="brand" href="/" aria-label="jobzzoo home"><img src="/jobzzoo-logo.png" width="1054" height="261" alt=""></a>
    <a class="button secondary" href="/">Find jobs</a>
  </div></header>
  <main class="wrap"><article class="policy-page">
    <h1>${title}</h1>
    <p class="policy-version">Version ${policyVersion}</p>
    ${body}
  </article></main>
  <footer class="footer"><nav class="wrap footer-links" aria-label="Legal and safety">
    <a href="/terms">Terms and Conditions</a><a href="/privacy">Privacy Notice</a><a href="/safety">Safety and reporting</a>
  </nav></footer>
</body>
</html>`;
}
