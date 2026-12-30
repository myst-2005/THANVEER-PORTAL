import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitUntil } from '@vercel/functions';
import { policyPage, policyVersion } from './policies.mjs';
import { canEnableFeedAds, enableFeedAds } from './feed-ads.mjs';
import { resetEmailConfig, sendResetEmail } from './reset-email.mjs';
import { categories, countries, currencies, employmentTypes, countryFromLocation,
  formatSalaryRange, parseSalaryRange } from './public/job-fields.mjs';

const hosted = process.env.VERCEL === '1';
const demo = !hosted && !process.env.TURSO_DATABASE_URL && process.argv.includes('--demo');
const resetEmail = resetEmailConfig({ hosted, demo });
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || (hosted ? '0.0.0.0' : '127.0.0.1');
const secure = hosted || process.env.SECURE_COOKIES === '1';
const uploadLimitMb = hosted ? 3 : 5;
const root = dirname(fileURLToPath(import.meta.url));
const adsenseVerification = '  <meta name="google-adsense-account" content="ca-pub-8865524429797261">\n';

function publicPageHtml(req, html) {
  const requestHost = hosted ? req.headers['x-forwarded-host'] || req.headers.host : req.headers.host;
  if (!/^(?:www\.)?jobzzoo\.com(?::\d+)?$/i.test(requestHost ?? '')) return html;
  return html.replace('</head>', adsenseVerification + '</head>');
}

const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, phone TEXT DEFAULT '',
    qualifications TEXT DEFAULT '', skills TEXT DEFAULT '', experience TEXT DEFAULT '',
    company TEXT DEFAULT '', about TEXT DEFAULT '', verification TEXT DEFAULT 'unsubmitted',
    cv INTEGER REFERENCES files(id), document INTEGER REFERENCES files(id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS password_resets (
    user INTEGER PRIMARY KEY REFERENCES users(id), token TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS password_reset_attempts (
    scope TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS password_reset_attempts_expires ON password_reset_attempts(expires);
  CREATE TABLE IF NOT EXISTS policy_acknowledgments (
    user INTEGER NOT NULL REFERENCES users(id),
    policy TEXT NOT NULL,
    version TEXT NOT NULL,
    accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user, policy, version)
  );
  CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, data BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recruiter_documents (
    recruiter INTEGER NOT NULL REFERENCES users(id),
    slot TEXT NOT NULL CHECK (slot IN ('identity','trade-license')),
    document_type TEXT CHECK (
      (slot='identity' AND document_type IS NOT NULL AND document_type IN ('passport','emirates_id'))
      OR (slot='trade-license' AND document_type IS NULL)
    ),
    file_id INTEGER NOT NULL UNIQUE REFERENCES files(id),
    PRIMARY KEY (recruiter,slot)
  );
  CREATE TRIGGER IF NOT EXISTS remove_replaced_recruiter_document
  AFTER UPDATE OF file_id ON recruiter_documents
  WHEN OLD.file_id <> NEW.file_id
  BEGIN
    DELETE FROM files WHERE id=OLD.file_id;
  END;
  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), company TEXT NOT NULL,
    title TEXT NOT NULL, location TEXT NOT NULL, category TEXT NOT NULL, salary TEXT NOT NULL,
    type TEXT NOT NULL, description TEXT NOT NULL, requirements TEXT NOT NULL,
    status TEXT NOT NULL, expires TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY, job INTEGER NOT NULL REFERENCES jobs(id),
    seeker INTEGER NOT NULL REFERENCES users(id), cv INTEGER NOT NULL REFERENCES files(id),
    status TEXT NOT NULL DEFAULT 'Submitted', created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(job, seeker)
  );
  CREATE TABLE IF NOT EXISTS demo_fixtures (name TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS auth_attempts (
    client TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS auth_attempts_expires ON auth_attempts(expires);
`;

async function connectDatabase() {
  const url = process.env.TURSO_DATABASE_URL;
  if (hosted || url) {
    if (!url || !process.env.TURSO_AUTH_TOKEN) {
      throw new Error('Connect Turso and configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');
    }
    const { createClient } = await import('@libsql/client');
    const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
    await client.executeMultiple(schema);
    return {
      all: async (sql, ...args) => (await client.execute({sql,args})).rows,
      async batch(statements) {
        return (await client.batch(statements, 'write')).map(result => ({
          changes:result.rowsAffected, lastInsertRowid:Number(result.lastInsertRowid)
        }));
      },
      run: async (sql, ...args) => {
        const result = await client.execute({sql,args});
        return { changes:result.rowsAffected, lastInsertRowid:Number(result.lastInsertRowid) };
      }
    };
  }
  const dbFile = resolve(process.env.DB_PATH || resolve(root, 'data', demo ? 'demo.sqlite' : 'portal.sqlite'));
  mkdirSync(dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;'+schema);
  return {
    all: (sql, ...args) => db.prepare(sql).all(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(({sql,args})=>db.prepare(sql).run(...args));
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    exec: sql => db.exec(sql)
  };
}
const database = await connectDatabase();
const { all, run } = database;
const get = async (sql, ...args) => (await all(sql,...args))[0];
const hash = value => createHash('sha256').update(value).digest('hex');
const derive = promisify(scrypt);
async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
const compare = (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b));
const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase() || (demo ? 'admin@example.test' : '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (demo ? 'ThanveerDemo2026!' : '');
if ((hosted || ADMIN_EMAIL || ADMIN_PASSWORD) && (!ADMIN_EMAIL || ADMIN_PASSWORD.length < 12 || (hosted && ADMIN_EMAIL.endsWith('.test')))) {
  throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD together. Use at least 12 password characters.');
}
if (ADMIN_EMAIL && !await get('SELECT id FROM users WHERE email=?',ADMIN_EMAIL)) {
  await run("INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'admin')",
    'Portal Admin', ADMIN_EMAIL, await passwordHash(ADMIN_PASSWORD));
}
const DEMO_SEEKER_EMAIL = 'demo.seeker@example.test';
if (demo && !await get('SELECT id FROM users WHERE email=?',DEMO_SEEKER_EMAIL)) {
  await run("INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'seeker')",
    'Demo Job Seeker', DEMO_SEEKER_EMAIL, await passwordHash('ThanveerSeeker2026!'));
}
const DEMO_RECRUITER_EMAIL = 'demo.recruiter@example.test';
if (demo && !await get('SELECT id FROM users WHERE email=?',DEMO_RECRUITER_EMAIL)) {
  await run(`INSERT OR IGNORE INTO users(name,email,password,role,company,about,verification)
    VALUES(?,?,?,'recruiter',?,?,'approved')`,
  'Demo Recruiter', DEMO_RECRUITER_EMAIL, await passwordHash('ThanveerRecruiter2026!'),
  'Demo Gulf Recruitment', 'Fictional company for testing recruiter features.');
}
if (demo && !await get("SELECT id FROM users WHERE email='listings@example.test'")) {
  const owner = (await run("INSERT INTO users(name,email,password,role,verification) VALUES(?,?,?,'recruiter','approved')",
    'Demo Listings', 'listings@example.test', await passwordHash(randomBytes(32).toString('hex')))).lastInsertRowid;
  const samples = [
    ['Frontend Developer','Malabar Digital','Kannur','₹25,000 – ₹40,000',0],
    ['Sales Executive','Coastline Retail','Thalassery','₹18,000 – ₹28,000',1],
    ['Staff Nurse','North Coast Care','Kannur','₹22,000 – ₹35,000',2],
    ['Guest Relations Associate','Palm Cove Retreat','Payyambalam','₹16,000 – ₹24,000',3],
    ['Primary School Teacher','Greenfield Learning','Taliparamba','₹20,000 – ₹32,000',4],
    ['Office Administrator','Beacon Services','Mattannur','₹18,000 – ₹25,000',5]
  ];
  for (const [title, company, location, salary, category] of samples) {
    await run(`INSERT INTO jobs(owner,company,title,location,category,salary,type,description,requirements,status,expires)
      VALUES(?,?,?,?,?,?,'Full-time',?,?,'live',date('now','+60 days'))`,
    owner, company, title, countryFromLocation(location), categories[category], formatSalaryRange(parseSalaryRange(salary)),
    `Join ${company} as a ${title.toLowerCase()} in India. Work with a local team and help deliver an excellent experience for our customers and community.`,
    'Relevant qualifications, clear communication and the ability to work collaboratively.');
  }
}
if (demo && !await get("SELECT name FROM demo_fixtures WHERE name='gulf-jobs'")) {
  const { id: owner } = await get("SELECT id FROM users WHERE email='listings@example.test'");
  const samples = [
    ['Office Administrator','Gulf Beacon Services','Kuwait City, Kuwait','KWD 350–500 / month',5],
    ['Primary School Teacher','Manama Learning Centre','Manama, Bahrain','BHD 480–680 / month',4],
    ['Guest Relations Associate','Muscat Palm Retreat','Muscat, Oman','OMR 300–450 / month',3],
    ['Staff Nurse','Doha Coast Care','Doha, Qatar','QAR 5,000–7,500 / month',2],
    ['Sales Executive','Riyadh Coastline Retail','Riyadh, Saudi Arabia','SAR 4,000–6,000 / month',1],
    ['Frontend Developer','Creekside Digital','Dubai, UAE','AED 6,000–9,000 / month',0]
  ];
  database.exec('BEGIN IMMEDIATE');
  try {
    if ((await run("INSERT OR IGNORE INTO demo_fixtures VALUES('gulf-jobs')")).changes) {
      for (const [title, company, location, salary, category] of samples) {
        await run(`INSERT INTO jobs(owner,company,title,location,category,salary,type,description,requirements,status,expires)
          VALUES(?,?,?,?,?,?,'Full-time',?,?,'live',date('now','+60 days'))`,
        owner, company, title, countryFromLocation(location), categories[category], formatSalaryRange(parseSalaryRange(salary)),
        `Join ${company} as a ${title.toLowerCase()} in ${countryFromLocation(location)}.`,
        'Relevant qualifications and experience, clear communication, and the ability to work with a team.');
      }
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function check(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}
function field(body, key, max, required = true) {
  const value = typeof body[key] === 'string' ? body[key].trim() : '';
  check(value.length <= max && (!required || value), 400, `Check the ${key} field.`);
  return value;
}
async function json(req) {
  check(req.headers['content-type']?.split(';')[0] === 'application/json', 415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= Math.ceil(uploadLimitMb * 1024 * 1024 / 3) * 4 + 30_000, 413, 'The upload is too large.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {}
  throw new HttpError(400, 'Invalid request data.');
}
function pdfUpload(file) {
  check(file && typeof file.name === 'string' && typeof file.data === 'string', 400, 'Select a PDF.');
  const data = Buffer.from(file.data, 'base64');
  check(data.length <= uploadLimitMb * 1024 * 1024 && data.subarray(0, 5).toString() === '%PDF-',
    400, `Upload a PDF up to ${uploadLimitMb} MB.`);
  return [file.name.slice(0,120),data];
}
const insertFile = 'INSERT INTO files(owner,name,data) VALUES(?,?,?)';
async function upload(user, file) {
  return (await run(insertFile, user.id, ...pdfUpload(file))).lastInsertRowid;
}
function isoDate() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' });
  return parts.format(new Date());
}
const userFields = `u.id,u.name,u.email,u.role,u.phone,u.qualifications,u.skills,u.experience,
  u.company,u.about,u.verification,u.cv,u.document`;
const verificationFields = `identity.document_type AS identity_type,
  identity.file_id AS identity_document, licence.file_id AS trade_license`;
const verificationJoins = `LEFT JOIN recruiter_documents identity ON identity.recruiter=u.id AND identity.slot='identity'
  LEFT JOIN recruiter_documents licence ON licence.recruiter=u.id AND licence.slot='trade-license'`;
const selectUser = `SELECT ${userFields},${verificationFields} FROM users u ${verificationJoins}`;
const documentCount = '(SELECT COUNT(*) FROM recruiter_documents WHERE recruiter=users.id)';
const reviewStatus = `CASE WHEN ${documentCount}=2 THEN 'pending' ELSE 'unsubmitted' END`;

async function submitRecruiterDocument(user, slot, body) {
  check(user.company && user.about,409,'Save your company details first.');
  const identity = slot === 'identity';
  const type = identity ? body.type : null;
  if (identity) {
    check(['passport','emirates_id'].includes(type),400,'Choose passport or Emirates ID.');
  } else {
    check(user.identity_document,409,'Upload a passport or Emirates ID first.');
  }
  const [,data] = pdfUpload(body.file);
  const filename = identity ? (type === 'passport' ? 'passport.pdf' : 'emirates-id.pdf') : 'trade-licence.pdf';
  await database.batch([
    { sql:insertFile, args:[user.id,filename,data] },
    { sql:`INSERT INTO recruiter_documents(recruiter,slot,document_type,file_id) VALUES(?,?,?,last_insert_rowid())
      ON CONFLICT(recruiter,slot) DO UPDATE SET document_type=excluded.document_type,file_id=excluded.file_id`,
      args:[user.id,slot,type] },
    { sql:`UPDATE users SET verification=${reviewStatus} WHERE id=?`, args:[user.id] },
    { sql:'INSERT OR IGNORE INTO policy_acknowledgments(user,policy,version) VALUES(?,?,?)',
      args:[user.id,'verification-notice',policyVersion] }
  ]);
}
const jobSelect = `SELECT j.*, (u.verification='approved' OR u.role='admin') AS verified
  FROM jobs j JOIN users u ON u.id=j.owner`;
const visible = "j.status='live' AND j.expires>=? AND u.active=1 AND (u.verification='approved' OR u.role='admin')";
const applicantSelect = `SELECT a.id,a.status,a.created,a.cv,j.title,u.name,u.email,u.qualifications,u.skills,u.experience
  FROM applications a JOIN jobs j ON a.job=j.id JOIN users u ON a.seeker=u.id`;
function presentJob(job) {
  const salary = parseSalaryRange(job.salary);
  return { ...job, location:countryFromLocation(job.location), salary:salary ? formatSalaryRange(salary) : '' };
}
const publicFiles = new Map([
  ['/', ['index.html','text/html; charset=utf-8']], ['/app.js',['app.js','text/javascript; charset=utf-8']],
  ['/job-fields.mjs',['job-fields.mjs','text/javascript; charset=utf-8']],
  ['/admin',['index.html','text/html; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],
  ['/dubai.webp',['dubai.webp','image/webp']],
  ['/ads.txt',['ads.txt','text/plain; charset=utf-8']],
  ['/jobzzoo-logo.png',['jobzzoo-logo.png','image/png']],
  ['/jobzzoo-icon.png',['jobzzoo-icon.png','image/png']], ['/favicon.ico',['favicon.ico','image/x-icon']]
]);
async function authLimit(req) {
  const now = Date.now();
  const ip = (hosted ? req.headers['x-real-ip'] : req.socket.remoteAddress) || 'unknown';
  const client = hash(ip);
  await run('DELETE FROM auth_attempts WHERE expires<=?',now);
  const attempt = await get(`INSERT INTO auth_attempts(client,count,expires) VALUES(?,1,?)
    ON CONFLICT(client) DO UPDATE SET count=auth_attempts.count+1
    WHERE auth_attempts.count<20 RETURNING count`,client,now+600_000);
  check(attempt,429,'Too many attempts. Try again in ten minutes.');
  return client;
}

async function passwordResetLimit(req, email) {
  const ip = (hosted ? req.headers['x-real-ip'] : req.socket.remoteAddress) || 'unknown';
  const now = Date.now();
  await run('DELETE FROM password_reset_attempts WHERE expires<=?',now);
  const take = (scope, value, minutes, limit) => get(
    `INSERT INTO password_reset_attempts(scope,count,expires) VALUES(?,1,?)
     ON CONFLICT(scope) DO UPDATE SET count=password_reset_attempts.count+1
     WHERE password_reset_attempts.count<? RETURNING count`,
    scope+':'+hash(value),now+minutes*60_000,limit);
  if (!await take('ip',ip,60,10)) return false;
  return Boolean(await take('address',email,5,1));
}

async function deliverPasswordReset(email) {
  const account = await get("SELECT id,email FROM users WHERE email=? AND active=1 AND role IN ('seeker','recruiter')",email);
  if (!account) return;
  const secret = randomBytes(32).toString('hex');
  const digest = hash(secret);
  const now = Date.now();
  // Repeated public requests must leave an existing reset link usable.
  const issued = await run(`INSERT INTO password_resets(user,token,expires) VALUES(?,?,?)
    ON CONFLICT(user) DO UPDATE SET token=excluded.token, expires=excluded.expires
    WHERE password_resets.expires<=?`,account.id,digest,now+30*60_000,now);
  if (!issued.changes) return;

  const status = await sendResetEmail(resetEmail,account.email,`/?recovery=1#reset=${secret}`);
  if (status>=200 && status<300) return;
  if (status>=400 && status<500 && status!==408) {
    await run('DELETE FROM password_resets WHERE user=? AND token=?',account.id,digest);
  }
  console.error('Password reset email delivery returned HTTP '+status+'.');
}
function cookie(res, value, age) {
  res.setHeader('Set-Cookie', `${secure ? '__Host-tk' : 'tk'}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`);
}
function jobInput(body) {
  const location = field(body,'location',80);
  check(countries.includes(location),400,'Choose a country.');
  const currency = field(body,'salaryCurrency',3);
  check(currencies.includes(currency),400,'Choose a salary currency.');
  check(body.salaryPeriod===undefined || body.salaryPeriod==='month',400,'Enter a monthly salary range.');
  const minText = field(body,'salaryMin',12);
  const maxText = field(body,'salaryMax',12);
  const amountPattern = /^\d{1,9}(?:\.\d{1,2})?$/;
  const min = Number(minText);
  const max = Number(maxText);
  check(amountPattern.test(minText) && amountPattern.test(maxText) && min > 0 && max > min,
    400,'Enter a salary range with a maximum greater than the minimum.');
  const values = [
    field(body,'company',100), field(body,'title',100), location,
    field(body,'category',40), formatSalaryRange({currency,min,max,period:'month'}), field(body,'type',30),
    field(body,'description',4000), field(body,'requirements',3000), field(body,'expires',10)
  ];
  check(categories.includes(values[3]) && employmentTypes.includes(values[5]),400,'Choose a category and employment type.');
  const expiry = new Date(values[8] + 'T00:00:00Z');
  check(Number.isFinite(+expiry) && expiry.toISOString().slice(0,10) === values[8] && values[8] >= isoDate(),
    400,'Choose a valid closing date on or after today.');
  return values;
}

async function route(req, res, path) {
  const method = req.method;
  const token = req.headers.cookie?.match(/(?:^|; )(?:(?:__Host-)?tk)=([a-f0-9]{64})(?:;|$)/)?.[1];
  const user = token && await get(`${selectUser}
    JOIN sessions s ON s.user=u.id WHERE s.token=? AND s.expires>? AND u.active=1`, hash(token), Date.now());
  function allow(...roles) {
    check(user,401,'Log in to continue.');
    check(roles.includes(user.role),403,'This action is unavailable for your account.');
  }
  if (method !== 'GET') {
    const requestHost = hosted ? req.headers['x-forwarded-host'] || req.headers.host : req.headers.host;
    const allowedOrigin = process.env.APP_ORIGIN || (hosted ? `https://${requestHost}` : secure ? '' : `http://${requestHost}`);
    check(req.headers.origin && req.headers.origin === allowedOrigin,403,'Request origin was rejected.');
  }
  if (method === 'GET' && path === '/api/session') return { user: user || null, demo, uploadLimitMb, policyVersion, passwordResetEmailAvailable:Boolean(resetEmail) };
  if (method === 'GET' && path === '/api/jobs') {
    return (await all(`${jobSelect} WHERE ${visible} ORDER BY j.created DESC,j.id DESC`, isoDate())).map(presentJob);
  }
  if (method === 'POST' && ['/api/login','/api/register'].includes(path)) {
    const authClient = await authLimit(req);
    const body = await json(req);
    const email = field(body,'email',254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && password.length <= 128 && password.length,400,'Enter a valid email and password.');
    let id;
    if (path === '/api/register') {
      const name = field(body,'name',100);
      check(['seeker','recruiter'].includes(body.role) && password.length >= 12,400,'Choose an account type and use at least 12 password characters.');
      check(body.termsVersion===policyVersion,400,'Review and accept the current Terms and Conditions before creating an account.');
      check(email !== ADMIN_EMAIL,409,'An account already uses that email.');
      const encoded = await passwordHash(password);
      const [result] = await database.batch([
        { sql:'INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,?)',args:[name,email,encoded,body.role] },
        { sql:"INSERT INTO policy_acknowledgments(user,policy,version) SELECT last_insert_rowid(),'terms',? WHERE changes()=1",
          args:[policyVersion] }
      ]);
      check(result.changes,409,'An account already uses that email.');
      id = result.lastInsertRowid;
    } else {
      const account = await get('SELECT id,password,active,role FROM users WHERE email=?',email);
      const stored = account?.password || '00000000000000000000000000000000:'+'0'.repeat(128);
      const encoded = await passwordHash(password, stored.split(':')[0]);
      const adminSignIn = body.adminOnly === true;
      check(compare(encoded, stored) && account?.active && adminSignIn === (account.role==='admin'),
        401,'Email or password is incorrect.');
      id = account.id;
    }
    await run('DELETE FROM auth_attempts WHERE client=?',authClient);
    if (token) await run('DELETE FROM sessions WHERE token=?',hash(token));
    await run('DELETE FROM sessions WHERE expires<=?',Date.now());
    const fresh = randomBytes(32).toString('hex');
    await run('INSERT INTO sessions VALUES(?,?,?)',hash(fresh),id,Date.now()+604800000);
    cookie(res,fresh,604800);
    return { user: await get(`${selectUser} WHERE u.id=?`,id) };
  }
  if (method === 'POST' && path === '/api/logout') {
    if (token) await run('DELETE FROM sessions WHERE token=?',hash(token));
    cookie(res,'',0);
    return {};
  }
  if (method === 'POST' && path === '/api/admin/password') {
    allow('admin');
    await authLimit(req);
    const body = await json(req);
    const current = typeof body.current === 'string' ? body.current : '';
    const password = typeof body.password === 'string' ? body.password : '';
    check(current.length>0 && current.length<=128 && password.length>=8 && password.length<=128,
      400,'Enter your current password and a new password of 8–128 characters.');
    const { password: stored } = await get('SELECT password FROM users WHERE id=?',user.id);
    check(compare(await passwordHash(current,stored.split(':')[0]),stored),401,'Current password is incorrect.');
    const [updated] = await database.batch([
      { sql:"UPDATE users SET password=? WHERE id=? AND password=? AND active=1 AND role='admin'",
        args:[await passwordHash(password),user.id,stored] },
      { sql:'DELETE FROM sessions WHERE user=? AND changes()=1',args:[user.id] }
    ]);
    check(updated.changes,409,'Your password changed. Sign in and try again.');
    cookie(res,'',0);
    return {};
  }
  if (method === 'POST' && path === '/api/password-reset/request') {
    check(resetEmail,503,'Reset emails are unavailable. Please contact Jobzzoo support.');
    const body = await json(req);
    const email = field(body,'email',254).toLowerCase();
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Enter a valid email address.');
    if (await passwordResetLimit(req,email)) {
      const delivery = deliverPasswordReset(email).catch(()=>{
        console.error('Password reset email delivery could not be confirmed.');
      });
      if (hosted) waitUntil(delivery);
    }
    res.statusCode = 202;
    return {};
  }
  const resetAccount = path.match(/^\/api\/users\/([1-9]\d*)\/password-reset$/);
  if (method === 'POST' && resetAccount) {
    allow('admin');
    const account = await get("SELECT id,email FROM users WHERE id=? AND active=1 AND role!='admin'",Number(resetAccount[1]));
    check(account,404,'Active account not found.');
    const secret = randomBytes(32).toString('hex');
    await run(`INSERT INTO password_resets(user,token,expires) VALUES(?,?,?)
      ON CONFLICT(user) DO UPDATE SET token=excluded.token, expires=excluded.expires`,
    account.id,hash(secret),Date.now()+30*60*1000);
    return { email:account.email, path:`/?recovery=1#reset=${secret}` };
  }
  if (method === 'POST' && path === '/api/password-reset') {
    await authLimit(req);
    const body = await json(req);
    const secret = typeof body.token === 'string' ? body.token : '';
    const password = typeof body.password === 'string' ? body.password : '';
    check(/^[a-f0-9]{64}$/.test(secret),400,'This reset link is invalid or has expired.');
    check(password.length>=12 && password.length<=128,400,'Use 12–128 characters for your new password.');
    const digest = hash(secret);
    const reset = await get('SELECT user FROM password_resets WHERE token=? AND expires>?',digest,Date.now());
    check(reset,400,'This reset link is invalid or has expired.');
    const encoded = await passwordHash(password);
    const [updated] = await database.batch([
      { sql:`UPDATE users SET password=? WHERE id=? AND active=1 AND role!='admin' AND
        EXISTS (SELECT 1 FROM password_resets WHERE user=users.id AND token=? AND expires>?)`,
        args:[encoded,reset.user,digest,Date.now()] },
      { sql:'DELETE FROM sessions WHERE user=? AND changes()=1',args:[reset.user] },
      { sql:'DELETE FROM password_resets WHERE user=? AND token=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND password=?)',
        args:[reset.user,digest,reset.user,encoded] }
    ]);
    check(updated.changes,400,'This reset link is invalid or has expired.');
    return {};
  }
  if (method === 'POST' && path === '/api/profile') {
    allow('seeker','recruiter');
    const body = await json(req);
    const name = field(body,'name',100);
    if (user.role === 'seeker') {
      const details = ['phone','qualifications','skills','experience'].map(key => field(body,key,1000,false));
      const cv = body.file ? await upload(user,body.file) : user.cv;
      await run('UPDATE users SET name=?,phone=?,qualifications=?,skills=?,experience=?,cv=? WHERE id=?',name,...details,cv,user.id);
    } else {
      const company = field(body,'company',100);
      const about = field(body,'about',2000);
      check(!body.file,400,'Upload identity and trade licence PDFs in their separate verification sections.');
      await run(`UPDATE users SET name=?,company=?,about=?,verification=
        CASE WHEN name<>? OR company<>? OR about<>? THEN ${reviewStatus} ELSE verification END WHERE id=?`,
      name,company,about,name,company,about,user.id);
    }
    return { user: await get(`${selectUser} WHERE u.id=?`,user.id) };
  }
  const documentPath = path.match(/^\/api\/recruiter\/verification\/(identity|trade-license)$/);
  if (method === 'POST' && documentPath) {
    allow('recruiter');
    const body = await json(req);
    check(body.privacyVersion===policyVersion,400,'Read and acknowledge the Privacy Notice before uploading verification documents.');
    await submitRecruiterDocument(user,documentPath[1],body);
    return { user: await get(`${selectUser} WHERE u.id=?`,user.id) };
  }
  if (method === 'GET' && path === '/api/dashboard') {
    allow('seeker','recruiter','admin');
    if (user.role === 'seeker') {
      const applications = await all(`SELECT a.id,a.status,a.created,j.title,j.company,j.location
        FROM applications a JOIN jobs j ON a.job=j.id WHERE a.seeker=? ORDER BY a.id DESC`,user.id);
      return { applications: applications.map(application=>({ ...application, location:countryFromLocation(application.location) })) };
    }
    if (user.role === 'recruiter') return {
      jobs: (await all(`${jobSelect} WHERE j.owner=? ORDER BY j.id DESC`,user.id)).map(presentJob),
      applications: await all(`${applicantSelect} WHERE j.owner=? ORDER BY a.id DESC`,user.id)
    };
    const applicants = await all(`${applicantSelect} ORDER BY a.id DESC`);
    return {
      users: await all(`SELECT u.id,u.name,u.email,u.role,u.company,u.about,u.verification,u.document,u.cv,u.active,${verificationFields}
        FROM users u ${verificationJoins} WHERE u.role!='admin' ORDER BY u.id DESC`),
      jobs: (await all(`${jobSelect} ORDER BY j.id DESC`)).map(presentJob),
      applications: applicants.length,
      applicants,
      live: (await get(`SELECT COUNT(*) AS total FROM jobs j JOIN users u ON u.id=j.owner WHERE ${visible}`,isoDate())).total
    };
  }
  let match = path.match(/^\/api\/jobs(?:\/(\d+))?$/);
  if (method === 'POST' && match) {
    allow('recruiter','admin');
    const id = Number(match[1]);
    const body = await json(req);
    if (user.role === 'recruiter') body.company = user.company;
    const values = jobInput(body);
    const status = user.role === 'admin' ? body.status : 'pending';
    check(user.role !== 'recruiter' || user.verification === 'approved',403,'Your company must be verified before submitting jobs.');
    check(['live','pending'].includes(status),400,'Choose a valid publication status.');
    if (id) {
      const job = await get('SELECT owner,status FROM jobs WHERE id=?',id);
      check(job && (job.owner === user.id || user.role === 'admin'),404,'Job not found.');
      if (status === 'live') {
        const owner = await get('SELECT active,role,verification FROM users WHERE id=?',job.owner);
        check(owner.active && (owner.role === 'admin' || owner.verification === 'approved'),409,'The recruiter must be active and verified.');
      }
      await run('UPDATE jobs SET company=?,title=?,location=?,category=?,salary=?,type=?,description=?,requirements=?,expires=?,status=? WHERE id=?',...values,status,id);
    } else {
      await run('INSERT INTO jobs(company,title,location,category,salary,type,description,requirements,expires,status,owner) VALUES(?,?,?,?,?,?,?,?,?,?,?)',...values,status,user.id);
    }
    return {};
  }
  match = path.match(/^\/api\/jobs\/(\d+)\/(apply|status)$/);
  if (method === 'POST' && match) {
    const id = Number(match[1]);
    if (match[2] === 'apply') {
      allow('seeker');
      check(await get(`${jobSelect} WHERE j.id=? AND ${visible}`,id,isoDate()),404,'This vacancy is no longer available.');
      check(user.cv,400,'Upload your CV in your profile before applying.');
      check((await run('INSERT OR IGNORE INTO applications(job,seeker,cv) VALUES(?,?,?)',id,user.id,user.cv)).changes,409,'You already applied for this job.');
    } else {
      allow('admin','recruiter');
      const job = await get(`${jobSelect} WHERE j.id=?`,id);
      check(job && (user.role === 'admin' || job.owner === user.id),404,'Job not found.');
      const { status } = await json(req);
      check((user.role === 'admin' ? ['live','rejected','closed'] : ['closed']).includes(status),400,'Invalid status.');
      if (status === 'live') {
        check(job.verified && job.expires >= isoDate() && (await get('SELECT active FROM users WHERE id=?',job.owner)).active,
          409,'The job must be open and the recruiter must be active and verified.');
      }
      await run('UPDATE jobs SET status=? WHERE id=?',status,id);
    }
    return {};
  }
  match = path.match(/^\/api\/users\/(\d+)$/);
  if (method === 'POST' && match) {
    allow('admin');
    const account = await get(`${selectUser} WHERE u.id=? AND u.role!='admin'`,Number(match[1]));
    check(account,404,'Account not found.');
    const { action,identityDocument,tradeLicense } = await json(req);
    if (['approve','reject'].includes(action)) {
      const complete = Boolean(account.identity_document && account.trade_license);
      check(account.role === 'recruiter' && (complete || (action === 'reject' && account.document)),
        400,'The recruiter must submit a passport or Emirates ID and a trade licence.');
      if (complete) {
        check(identityDocument === account.identity_document && tradeLicense === account.trade_license,
          409,'The documents changed. Reload the dashboard and review the latest uploads.');
      }
      const updated = await run(`UPDATE users SET verification=? WHERE id=?
        AND (SELECT file_id FROM recruiter_documents WHERE recruiter=users.id AND slot='identity') IS ?
        AND (SELECT file_id FROM recruiter_documents WHERE recruiter=users.id AND slot='trade-license') IS ?`,
      action === 'approve' ? 'approved' : 'rejected',account.id,account.identity_document,account.trade_license);
      check(updated.changes,409,'The documents changed. Reload the dashboard and review the latest uploads.');
    } else {
      check(['disable','enable'].includes(action),400,'Invalid action.');
      await run('UPDATE users SET active=? WHERE id=?',action === 'enable' ? 1 : 0,account.id);
      if (action === 'disable') await run('DELETE FROM sessions WHERE user=?',account.id);
    }
    return {};
  }
  match = path.match(/^\/api\/applications\/(\d+)$/);
  if (method === 'POST' && match) {
    allow('recruiter','admin');
    const id = Number(match[1]);
    const application = await get('SELECT j.owner FROM applications a JOIN jobs j ON a.job=j.id WHERE a.id=?',id);
    check(application && (user.role === 'admin' || application.owner === user.id),404,'Application not found.');
    const { status } = await json(req);
    check(['Submitted','In review','Shortlisted','Rejected','Hired'].includes(status),400,'Invalid application status.');
    await run('UPDATE applications SET status=? WHERE id=?', status,id);
    return {};
  }
  match = path.match(/^\/api\/files\/(\d+)(\/preview)?$/);
  if (method === 'GET' && match) {
    allow('seeker','recruiter','admin');
    const file = await get(`SELECT f.name,f.data FROM files f WHERE f.id=? AND (
      f.owner=?
      OR (?='recruiter' AND EXISTS(
        SELECT 1 FROM applications a JOIN jobs j ON a.job=j.id WHERE a.cv=f.id AND j.owner=?
      ))
      OR (?='admin' AND (
        EXISTS(SELECT 1 FROM users WHERE document=f.id OR cv=f.id)
        OR EXISTS(SELECT 1 FROM recruiter_documents WHERE file_id=f.id)
        OR EXISTS(SELECT 1 FROM applications WHERE cv=f.id)
      ))
    )`,Number(match[1]),user.id,user.role,user.id,user.role);
    check(file,404,'File not found.');
    const encodedName = encodeURIComponent(file.name.toWellFormed()).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
    const disposition = match[2] ? 'inline' : 'attachment';
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`${disposition}; filename*=UTF-8''${encodedName}`,
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Cross-Origin-Resource-Policy':'same-origin'});
    res.end(Buffer.from(file.data));
    return;
  }
  throw new HttpError(404,'Page not found.');
}

createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (secure) res.setHeader('Strict-Transport-Security','max-age=31536000');
  try {
    const url = new URL(req.url,'http://localhost');
    const path = url.pathname;
    if (req.method === 'GET') {
      const policy = policyPage(path);
      if (policy) {
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        return res.end(publicPageHtml(req,policy));
      }
    }
    const file = publicFiles.get(path);
    if (file && req.method === 'GET') {
      if (path === '/admin') res.setHeader('X-Robots-Tag','noindex');
      let content;
      try { content = readFileSync(resolve(root,'public',file[0])); }
      catch { throw new HttpError(404,'Asset not found.'); }
      if (path === '/') {
        content = publicPageHtml(req,content.toString('utf8'));
        res.setHeader('Cache-Control','private, no-store');
        if (canEnableFeedAds(req,url,hosted)) {
          const live = await all(`SELECT j.id FROM jobs j JOIN users u ON u.id=j.owner WHERE ${visible} LIMIT 8`,isoDate());
          if (live.length===8) content = enableFeedAds(res,content);
        }
      }
      res.writeHead(200,{'Content-Type':file[1]});
      return res.end(content);
    }
    res.setHeader('Cache-Control','no-store');
    const response = await route(req,res,path);
    if (!res.writableEnded) {
      res.writeHead(res.statusCode,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(response));
    }
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.headersSent && !res.destroyed) {
      res.writeHead(error.status || 500,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({ error: error.status ? error.message : 'Something went wrong. Please try again.' }));
    }
  }
}).listen(port,host,()=>console.log(`jobzzoo is running at http://${host}:${port}${demo ? ' (demo)' : ''}`));
