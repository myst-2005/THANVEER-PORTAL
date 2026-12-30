import { categories, categoryTitles, countries, currencies, employmentTypes, gulfCountries, payPeriods,
  defaultCurrency, parseSalaryRange } from './job-fields.mjs';

const $ = selector => document.querySelector(selector);
const adBoot = $('script[data-feed-ads]');
let sessionLoaded = false;
let feedAd;
const paths = {
  pin:'<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external:'<path d="M7 17 17 7M7 7h10v10"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  brief:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13a23 23 0 0 0 18 0m-9 1v3"/>',
  code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  trend:'<path d="m3 17 6-6 4 4 7-9m-6 0h6v6"/>',
  health:'<path d="M8 4h8v4h4v8h-4v4H8v-4H4V8h4Z"/><path d="M9 12h6m-3-3v6"/>',
  bell:'<path d="M3 17h18M5 15a7 7 0 0 1 14 0H5Zm7-9V4m-2 0h4"/>',
  book:'<path d="m2 9 10-5 10 5-10 5L2 9Zm4 2v5c3 3 9 3 12 0v-5m4-2v6"/>',
  office:'<path d="M4 21h16M6 21V4h12v17M9 8h1m4 0h1m-6 4h1m4 0h1m-4 9v-4h2v4"/>',
  check:'<path d="m12 2 2.5 2 3.2.2 1.1 3 2.4 2-1 3 .4 3.2-2.9 1.5-1.7 2.7-3-1-3 1-1.7-2.7-2.9-1.5.4-3.2-1-3 2.4-2 1.1-3 3.2-.2L12 2Z"/><path d="m9 11 2 2 4-4"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  eye:'<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  camera:'<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>'
};
const icon = key => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const categoryIcons = ['code','trend','health','bell','book','office','camera','bell'];
const categoryTone = index => Math.max(0,index) % 6 + 1;
const statuses = ['Submitted','In review','Shortlisted','Rejected','Hired'];
const roleName = { seeker:'Job seeker', recruiter:'Recruiter', admin:'Admin' };
const state = { user:null, jobs:[], demo:false, query:'', location:'', category:'', data:{}, tab:'', jobError:'', jobsLoading:true, resumeJob:null, uploadLimitMb:5, policyVersion:'', passwordResetEmailAvailable:false };
const adminPage = location.pathname==='/admin';
const dialog = $('#dialog');
let toastTimer;

document.querySelectorAll('[data-icon]').forEach(element=>element.innerHTML=icon(element.dataset.icon));
function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>toast.classList.remove('show'),4500);
}
async function api(path,body) {
  const response = await fetch('/api'+path, body === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
const button = (label,action,id='',tone='secondary') =>
  `<button type="button" class="button ${tone}" data-action="${action}" data-id="${id}">${label}</button>`;
const options = (values,selected) => values.map(value=>
  `<option${value===selected?' selected':''}>${escape(value)}</option>`).join('');
const badge = (text,kind='') => `<span class="badge ${kind}">${escape(text)}</span>`;
const verifiedBadge = () => state.demo
  ? `<span class="badge demo" title="Fictional demo vacancy">Demo vacancy</span>`
  : `<span class="badge" title="Verified recruiter">${icon('check')} Verified<span class="visually-hidden"> recruiter</span></span>`;
const statusBadge = text => badge(text[0].toUpperCase()+text.slice(1),['pending','closed','rejected'].includes(text)?text:'');
const prettyDate = value => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'})
  .format(new Date(value.length===10?value+'T00:00:00Z':value.replace(' ','T')+'Z'));
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const isExpired = job => job.expires < today();
function locationMatches(location, filter) {
  if (filter==='GCC') return gulfCountries.includes(location);
  return !filter || location===filter;
}
$('#search-form').elements.location.insertAdjacentHTML('beforeend',options(countries));

function renderHeader() {
  $('#header-actions').innerHTML = adminPage
    ? state.user ? button('Log out','logout','','ghost') : button('Admin sign-in','admin-login','','primary')
    : state.user
    ? button('Dashboard','dashboard','','secondary')+button('Log out','logout','','ghost')
    : button('Log in','login','','ghost')+button(icon('plus')+' Post a job','employers','','primary');
  $('.main-nav').hidden = adminPage;
  $('.main-nav a').classList.toggle('active',location.hash!=='#dashboard');
}
function jobCard(job) {
  const tone = categoryTone(categories.indexOf(job.category));
  const initials = job.company.split(/\s+/).slice(0,2).map(word=>word[0]?.toUpperCase()??'').join('');
  return `<article class="job-card">
    <div class="job-top"><div class="company"><span class="tile tone-${tone}">${escape(initials)}</span><span>${escape(job.company)}</span></div>${job.verified?verifiedBadge():''}</div>
    <h3><button class="job-title" data-action="details" data-id="${job.id}">${escape(job.title)}</button></h3>
    <div class="metadata job-meta"><span>${icon('pin')} ${escape(job.location || 'Country not specified')}</span><span>${icon('brief')} ${escape(job.type)}</span></div>
    <div class="job-foot"><span class="salary">${escape(job.salary || 'Salary range unavailable')}</span><span class="view-job" aria-hidden="true">${icon('arrow')}</span></div>
  </article>`;
}
function renderHome() {
  const terms = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = state.jobs.filter(job=>{
    const searchable = [job.title,job.company,job.location,job.category,job.type,job.description,job.requirements].join(' ').toLowerCase();
    return terms.every(term=>searchable.includes(term)) && locationMatches(job.location,state.location);
  });
  $('#hero-description').textContent = state.demo
    ? 'Explore demo vacancies across the Gulf and India.'
    : 'Explore vacancies from verified employers across the Gulf and India.';
  $('#category-grid').innerHTML = categories.map((category,index)=>{
    const count = matches.filter(job=>job.category===category).length;
    return `<button class="category-card ${state.category===category?'selected':''}" data-category="${escape(category)}" aria-pressed="${state.category===category}">
      <span class="tile tone-${categoryTone(index)}">${icon(categoryIcons[index] ?? 'brief')}</span><span class="category-copy"><strong>${escape(category)}</strong>
      <small>${count} ${count===1?'job':'jobs'}</small></span><span class="category-arrow">${icon('external')}</span></button>`;
  }).join('');
  document.querySelectorAll('.popular [data-location]').forEach(chip=>{
    chip.setAttribute('aria-pressed',String(state.location.toLowerCase()===chip.dataset.location.toLowerCase()));
  });
  const shown = matches.filter(job=>!state.category || job.category===state.category);
  const sort = $('#sort').value;
  if (sort==='az') shown.sort((a,b)=>a.title.localeCompare(b.title));
  if (sort==='oldest') shown.sort((a,b)=>a.created.localeCompare(b.created)||a.id-b.id);
  const filters = [state.query,state.location,state.category].filter(Boolean);
  $('.employer-callout').hidden = filters.length>0;
  $('#jobs-heading').textContent = filters.length ? 'Search results' : 'Latest jobs';
  const resultsCopy = $('#results-copy');
  resultsCopy.hidden = Boolean(filters.length && !state.demo);
  if (state.demo) resultsCopy.textContent = filters.length ? 'Demo vacancies' : `${state.jobs.length} demo vacancies`;
  else resultsCopy.textContent = 'Open roles from verified employers.';
  $('#filter-summary').innerHTML = filters.length ? `<div class="filter-line"><span>${shown.length} ${shown.length===1?'job':'jobs'} · ${escape(filters.join(' · '))}</span><button class="text-button" data-action="view-all">Clear filters</button></div>` : '';
  let content = shown.map(jobCard).join('');
  if (!shown.length) {
    if (state.jobsLoading) content = empty('Loading vacancies…');
    else if (state.jobError) content = empty('Could not load jobs',state.jobError,button('Try again','reload'));
    else if (filters.length) content = empty('No matching jobs','Try a different keyword, location or category.');
    else content = empty('No open vacancies yet','Check back for new listings from verified employers.');
  }
  const grid = $('#job-grid');
  if (feedAd) {
    for (const card of [...grid.children]) if (card!==feedAd) card.remove();
    feedAd.insertAdjacentHTML('beforebegin',content);
  } else {
    grid.innerHTML = content;
  }
  const eligible = adBoot && sessionLoaded && !state.demo && !state.user && shown.length>=8;
  if (feedAd) feedAd.hidden = !eligible;
  else if (eligible) {
    feedAd = document.createElement('aside');
    feedAd.className = 'feed-ad';
    feedAd.setAttribute('aria-label','Advertisements');
    feedAd.innerHTML = `<span>Advertisements</span>
      <ins class="adsbygoogle" data-ad-client="ca-pub-8865524429797261"
        data-ad-slot="6923690789" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    grid.append(feedAd);
    const script = document.createElement('script');
    script.nonce = adBoot.nonce;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8865524429797261';
    script.addEventListener('error',()=>{ feedAd.remove(); feedAd = undefined; },{once:true});
    document.head.append(script);
    (window.adsbygoogle ||= []).push({});
  }
}
function empty(title,message='',action='') {
  return `<div class="empty"><h3>${escape(title)}</h3><p>${escape(message)}</p>${action}</div>`;
}
function scrollJobs() {
  renderHome();
  $('#jobs-heading').focus({preventScroll:true});
  $('#jobs').scrollIntoView({block:'start'});
}
async function loadJobs() {
  state.jobsLoading = true;
  state.jobError = '';
  try { state.jobs = await api('/jobs'); }
  catch (error) { state.jobError = error.message; }
  finally { state.jobsLoading = false; renderHome(); }
}
function openDialog(title,markup) {
  $('#dialog-inner').innerHTML = `<div class="dialog-head"><h2 id="dialog-title" tabindex="-1">${escape(title)}</h2>
    <button class="icon-button" type="button" aria-label="Close dialog" data-action="close-dialog">${icon('close')}</button></div>${markup}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('#dialog-title').focus({preventScroll:true});
}
function input(label,key,value='',type='text',extra='required') {
  return `<label>${label}<input name="${key}" type="${type}" value="${escape(value)}" ${extra}></label>`;
}
function textarea(label,key,value='',extra='required') {
  return `<label>${label}<textarea name="${key}" ${extra}>${escape(value)}</textarea></label>`;
}
function select(label,key,values,selected) {
  return `<label>${label}<select name="${key}">${options(values,selected)}</select></label>`;
}
const fileField = (label,required=false) => `<label>${label}<input type="file" name="file" accept=".pdf,application/pdf"${required?' required':''}><small>PDF, up to ${state.uploadLimitMb} MB</small></label>`;
const errorMarkup = '<p class="error" role="alert"></p>';
const submit = label => `<button class="button primary" type="submit">${label}</button>`;
const acknowledgment = (name,copy) => `<label class="policy-check">
  <input type="checkbox" name="${name}" value="${escape(state.policyVersion)}" required><span>${copy}</span></label>`;
const privacyLink = '<a href="/privacy" target="_blank" rel="noopener">Privacy Notice</a>';
let pendingJob = null;
let loginRole = 'Job seeker';
let resetToken = '';
function auth(mode,role=loginRole) {
  if (adBoot) {
    const query = new URLSearchParams({account:mode});
    if (role==='Recruiter') query.set('recruiter','1');
    if (pendingJob) query.set('job',String(pendingJob));
    location.assign('/?'+query);
    return;
  }
  loginRole = role;
  const register = mode==='register';
  const admin = mode==='admin-login';
  const job = !admin && state.jobs.find(item=>item.id===pendingJob);
  const introduction = job ? (register?'Create a job seeker account to continue your application.':'Log in as a job seeker to continue your application.')
    : register?'Choose how you’ll use jobzzoo.'
    : admin?'Sign in to review employers, vacancies and accounts.':'Access your jobzzoo account.';
  let roleField = '';
  if (register) roleField = job ? '<input type="hidden" name="role" value="Job seeker">' : select('Account type','role',['Job seeker','Recruiter'],role);
  openDialog(register?'Create your account':admin?'Admin sign-in':'Log in',`
    <p class="dialog-text">${introduction}</p>
    ${job?`<div class="application-context"><strong>${escape(job.title)}</strong><span>${escape(job.company)}</span></div>`:''}
    ${state.demo && admin ? '<div class="demo-note"><strong>Demo admin</strong><br>admin@example.test · ThanveerDemo2026!</div>' : ''}
    <form class="form" data-form="${mode}">
      ${register?input('Full name','name','','text','required maxlength="100" autocomplete="name"'):''}
      ${roleField}
      ${input('Email address','email','','email','required maxlength="254" autocomplete="email"')}
      ${input('Password','password','','password',register?'required minlength="12" maxlength="128" autocomplete="new-password"':'required maxlength="128" autocomplete="current-password"')}
      ${register?'<label><small>Use at least 12 characters.</small></label>':''}
      ${register?acknowledgment('termsVersion',
        `I am at least 18, agree to the <a href="/terms" target="_blank" rel="noopener">Terms and Conditions</a>, and have read the ${privacyLink}.`):''}
      ${errorMarkup}${submit(register?'Create account':job?'Log in and continue':'Log in')}
    </form>${register?'':button('Forgot password?','forgot-password','','ghost')}${admin?'':`<div class="dialog-switch">${register?'Already have an account?':'New to the portal?'}
    <button class="text-button" data-action="${register?'login':'register'}">${register?'Log in':'Create an account'}</button></div>`}
    ${job?'<button class="text-button" data-action="close-dialog">Back to vacancy</button>':''}`);
}
function passwordForm(admin=false) {
  openDialog(admin?'Change admin password':'Set a new password',`<form class="form" data-form="${admin?'admin-password':'password-reset'}">
    ${admin?input('Current password','current','','password','required maxlength="128" autocomplete="current-password"'):''}
    ${input('New password','password','','password',`required minlength="${admin?8:12}" maxlength="128" autocomplete="new-password"`)}
    ${input('Confirm new password','confirm','','password','required maxlength="128" autocomplete="new-password"')}
    ${errorMarkup}${submit('Save new password')}
  </form>`);
}
const passwordSupport = '<a class="button secondary" href="mailto:muhammednazilmyst@gmail.com?subject=Jobzzoo%20password%20reset">Email support</a>';
function forgotPassword() {
  const canEmail = !adminPage && state.passwordResetEmailAvailable;
  const content = canEmail
    ? `<p class="dialog-text">Enter the email address you use to sign in.</p>
      <form class="form" data-form="request-password-reset">
        ${input('Email address','email','','email','required maxlength="254" autocomplete="email"')}
        ${errorMarkup}${submit('Email me a reset link')}
      </form>`
    : `<p class="dialog-text">${adminPage?'Contact the Jobzzoo site operator to recover admin access.':'Email Jobzzoo support from the email address on your account to request a reset link.'}</p>`;
  openDialog('Forgot your password?',`${content}<div class="dialog-switch">${passwordSupport}
    ${button('Back to sign-in',adminPage?'admin-login':'login','','ghost')}</div>`);
}
function employerEntry() {
  pendingJob = null;
  if (['admin','recruiter'].includes(state.user?.role)) {
    state.tab = 'Job postings';
    goDashboard();
    return;
  }
  if (state.user) {
    openDialog('For employers','<p class="dialog-text">Posting vacancies requires a recruiter account and company verification.</p>');
    return;
  }
  openDialog('Hire local talent',`<p class="dialog-text">Create a recruiter account, submit your company for verification, and post vacancies for free.</p>
    <div class="row-actions">${button('Create recruiter account','recruiter-register','','primary')}${button('Log in','login')}</div>`);
}
function details(job) {
  if (!job) return;
  openDialog(job.title,`<p class="vacancy-company">${escape(job.company)} ${job.verified?verifiedBadge():''}</p>
    <div class="vacancy-facts"><strong class="salary">${escape(job.salary || 'Salary range unavailable')}</strong>
      <div class="metadata"><span>${icon('pin')} ${escape(job.location || 'Country not specified')}</span><span>${icon('brief')} ${escape(job.type)}</span><span>${escape(job.category)}</span></div></div>
    <div class="details"><h3>About the role</h3><p>${escape(job.description)}</p></div>
    <div class="details"><h3>Requirements</h3><p>${escape(job.requirements)}</p></div>
    <div class="details"><h3>Apply by</h3><p>${prettyDate(job.expires)}</p></div>
    <p class="dialog-text"><a class="text-button" href="/safety" target="_blank" rel="noopener">Report this listing</a></p>
    ${state.user && state.user.role!=='seeker'?'':button('Apply now','apply',job.id,'primary')}`);
}
function dismissDialog() {
  const job = state.jobs.find(item=>item.id===pendingJob);
  pendingJob = null;
  if (job) details(job);
  else dialog.close();
}
function goDashboard() {
  if (location.hash === '#dashboard') renderRoute();
  else location.hash = 'dashboard';
}
let routeVersion = 0;
async function renderRoute() {
  const version = ++routeVersion;
  const dashboard = adminPage ? state.user?.role==='admin' : location.hash==='#dashboard' && Boolean(state.user);
  $('#home').hidden = adminPage || dashboard;
  $('#dashboard').hidden = !dashboard;
  renderHeader();
  if (!dashboard) {
    if (adminPage) {
      if (state.user) {
        openDialog('Admin sign-in',`<p class="dialog-text">Sign out of your current account to continue.</p>${button('Log out','logout','','primary')}`);
      } else {
        auth('admin-login');
      }
      return;
    }
    if (location.hash==='#home') window.scrollTo({top:0});
    return;
  }
  const panel = $('#dashboard');
  panel.innerHTML = empty('Loading your dashboard…');
  try {
    const data = await api('/dashboard');
    if (version !== routeVersion) return;
    state.data = data;
    renderDashboard();
  } catch (error) {
    if (version === routeVersion) panel.innerHTML = empty('Dashboard unavailable',error.message,button('Try again','dashboard'));
  }
}
function row(title,description,actions='',extra='') {
  return `<article class="row-card"><div><h3>${escape(title)}</h3><p>${escape(description)}</p>${extra}</div><div class="row-actions">${actions}</div></article>`;
}
function list(rows,title,description) {
  return rows.length ? `<div class="dash-list">${rows.join('')}</div>` : empty(title,description);
}
const download = (id,label) => `<a class="button secondary" href="/api/files/${id}">${label}</a>`;
const preview = (id,label) => `<a class="button secondary file-preview" href="/api/files/${id}/preview"
  target="_blank" rel="noopener" title="Opens in a new tab">${icon('eye')} View ${escape(label)}</a>`;
const identityTypes = { passport:'Passport', emirates_id:'Emirates ID' };
function employerVerification(user) {
  const hasCompany = Boolean(user.company && user.about);
  const complete = Boolean(user.identity_document && user.trade_license);
  const guidance = user.verification==='approved'
    ? 'Your company is verified. Your documents are on file.'
    : complete && user.verification==='pending'
    ? 'Both documents are on file and waiting for review. You can leave this page.'
    : user.verification==='rejected'
    ? 'Your verification needs attention. Replace any document that needs correcting.'
    : 'Complete the steps below. Review begins after both documents are received.';
  const received = (id,label,form) => id
    ? `<div class="verification-received"><strong>Received · ${label}</strong>${download(id,`Download ${label}`)}</div>
       <details class="verification-replace"><summary>Replace ${label.toLowerCase()}</summary>
       <p>Upload a replacement only if the current document needs updating. Replacing it sends your verification for review again.</p>${form}</details>`
    : form;
  const identityLabel = identityTypes[user.identity_type] || 'identity document';
  const identityForm = `<form class="form" data-form="verification-identity">
        <label>Document type<select name="type" required>
          <option value="">Select a document type</option>
          ${Object.entries(identityTypes).map(([type,label])=>`<option value="${type}"${user.identity_type===type?' selected':''}>${label}</option>`).join('')}
        </select></label>
        ${fileField('Identity document',true)}
        ${acknowledgment('privacyVersion',`I have read the ${privacyLink} and am authorised to submit this document for verification.`)}
        ${errorMarkup}${submit(user.identity_document?'Upload replacement':'Upload identity document')}
      </form>`;
  const licenceForm = `<form class="form" data-form="verification-licence">
        ${fileField('Trade licence',true)}
        ${acknowledgment('privacyVersion',`I have read the ${privacyLink} and am authorised to submit this document for verification.`)}
        ${errorMarkup}${submit(user.trade_license?'Upload replacement':'Upload trade licence')}
      </form>`;
  return `<div class="panel"><h2>Company verification</h2>
    <p>Verification status ${statusBadge(user.verification)}</p>
    <p class="verification-guidance">${guidance}</p>
    ${user.document?download(user.document,'Download previous verification PDF'):''}
    <form class="form" data-form="profile">
      ${input('Full name','name',user.name,'text','required maxlength="100"')}
      ${input('Company name','company',user.company,'text','required maxlength="100"')}
      ${textarea('Company details','about',user.about,'required maxlength="2000"')}
      ${errorMarkup}${submit('Save company details')}
    </form>
    <section class="verification-step" aria-labelledby="identity-step">
      <h3 id="identity-step" tabindex="-1">1. Personal verification</h3>
      <p>${user.identity_document?'Only you and admins can access this document.':'Choose a passport or Emirates ID. Only you and admins can access your verification documents.'}</p>
      ${hasCompany?received(user.identity_document,identityLabel,identityForm):'<p>Save your company details to start verification.</p>'}
    </section>
    <section class="verification-step" aria-labelledby="licence-step">
      <h3 id="licence-step" tabindex="-1">2. Company trade licence</h3>
      ${user.identity_document?received(user.trade_license,'Trade licence',licenceForm):'<p>Upload your identity document to unlock this step.</p>'}
    </section>
  </div>`;
}
function profile() {
  const user = state.user;
  if (user.role==='recruiter') return employerVerification(user);
  return `<div class="panel"><h2>Your profile</h2>
    <p>Portal admins can view your CV. Employers receive the uploaded CV when you apply to their jobs.</p>
    <form class="form" data-form="profile">
      ${input('Full name','name',user.name,'text','required maxlength="100"')}
      ${input('Phone number','phone',user.phone,'tel','maxlength="40"')}
      ${textarea('Qualifications','qualifications',user.qualifications,'maxlength="1000"')}
      ${textarea('Skills','skills',user.skills,'maxlength="1000"')}
      ${textarea('Experience','experience',user.experience,'maxlength="1000"')}
      ${fileField('CV or résumé')}${user.cv?download(user.cv,'Download current CV'):''}
      ${errorMarkup}${submit('Save profile')}
    </form></div>`;
}
function dashJob(job) {
  const admin = state.user.role==='admin';
  let actions = badge(isExpired(job)&&job.status==='live'?'Expired':job.status,job.status);
  if (admin || state.user.verification==='approved') actions += button('Edit','edit-job',job.id);
  if (admin && !isExpired(job) && job.status!=='live') actions += button('Publish','job-live',job.id,'primary');
  if (admin && job.status==='pending') actions += button('Reject','job-rejected',job.id);
  if (['live','pending'].includes(job.status)) actions += button('Close','job-closed',job.id);
  return row(job.title,`${job.company} · ${job.location || 'Country not specified'} · Closes ${prettyDate(job.expires)}`,actions);
}
function dashApplicant(application) {
  return row(application.name,`${application.title} · ${application.email}`,
    statusBadge(application.status)+preview(application.cv,'CV')+download(application.cv,'Download CV')+button('Update status','applicant-status',application.id),
    [application.qualifications,application.skills,application.experience].filter(Boolean).map(text=>`<p>${escape(text)}</p>`).join(''));
}
function dashUser(user) {
  let actions = '';
  if (user.role==='recruiter') {
    actions += statusBadge(user.verification);
    if (user.identity_document) actions += preview(user.identity_document,identityTypes[user.identity_type] || 'identity document');
    if (user.trade_license) actions += preview(user.trade_license,'trade licence');
    if (user.document) actions += preview(user.document,'previous verification PDF');
    if (user.identity_document && user.trade_license && user.verification!=='approved') {
      actions += button('Approve','user-approve',user.id,'primary');
    }
    if ((user.trade_license || user.document) && user.verification!=='rejected') {
      actions += button('Reject','user-reject',user.id);
    }
  }
  if (user.role==='seeker' && user.cv) actions += preview(user.cv,'CV');
  actions += button(user.active?'Disable account':'Enable account',user.active?'user-disable':'user-enable',user.id);
  if (user.active) actions += button('Password reset','issue-password-reset',user.id);
  return row(user.company || user.name,`${user.name} · ${user.email} · ${roleName[user.role]}`,actions,
    user.about?`<p>${escape(user.about)}</p>`:'');
}
function stats(data) {
  const stats = [[data.live,'Live jobs'],[data.users.filter(u=>u.verification==='pending').length,'Recruiters awaiting review'],
    [data.jobs.filter(j=>j.status==='pending').length,'Jobs awaiting review'],[data.applications,'Applications']];
  return `<div class="stats">${stats.map(([value,label])=>`<div class="row-card stat"><div><strong>${value}</strong><span>${label}</span></div></div>`).join('')}</div>`;
}
function renderDashboard() {
  const { user, data } = state;
  const tabs = user.role==='seeker'?['My applications','My profile']:
    user.role==='recruiter'?['Job postings','Applicants','Company verification']:['Job postings','Applicants','Recruiters','Job seekers'];
  if (!tabs.includes(state.tab)) state.tab = user.role==='recruiter'&&user.verification!=='approved'?'Company verification':tabs[0];
  const tab = state.tab;
  let content;
  if (tab==='My profile' || tab==='Company verification') content = profile();
  if (tab==='My applications') content = list(data.applications.map(item=>row(item.title,
    `${item.company} · Applied ${prettyDate(item.created)}`,statusBadge(item.status))), 'No applications yet','Your applications and their status will appear here.');
  if (tab==='Job postings') content = list(data.jobs.map(dashJob),'No job postings yet',
    user.role==='recruiter'&&user.verification!=='approved'?'Complete personal and company verification before posting a job.':'Add a vacancy to start recruiting.');
  if (tab==='Applicants') {
    const applications = user.role==='admin' ? data.applicants : data.applications;
    content = list(applications.map(dashApplicant),'No applicants yet',user.role==='admin'?'Submitted applications will appear here.':'Applications to your jobs will appear here.');
  }
  if (tab==='Recruiters' || tab==='Job seekers') content = list(data.users.filter(item=>item.role===(tab==='Recruiters'?'recruiter':'seeker')).map(dashUser),
    `No ${tab.toLowerCase()} yet`,'Registered accounts will appear here.');
  const canPost = user.role==='admin' || (user.role==='recruiter' && user.verification==='approved');
  $('#dashboard').innerHTML = `<div class="dash-head"><div><h1>${roleName[user.role]} dashboard</h1><p>Welcome, ${escape(user.name)}.</p></div>
    <div class="row-actions">${user.role==='admin'?button('Change password','admin-password'):''}
    ${canPost?button('Post a job','edit-job','','primary'):'<a class="button secondary" href="#home">Browse jobs</a>'}</div></div>
    ${user.role==='admin'?stats(data):''}
    <nav class="dash-tabs" aria-label="Dashboard sections">${tabs.map(label=>`<button type="button" data-tab="${label}" class="${label===tab?'active':''}"${label===tab?' aria-current="page"':''}>${label}</button>`).join('')}</nav>${content}`;
}
function jobEditor(job={}) {
  const salary = parseSalaryRange(job.salary);
  const titles = new Map();
  for (const title of [
    ...Object.values(categoryTitles).flat(),
    ...state.jobs.map(item=>item.title),
    ...state.data.jobs.map(item=>item.title),
  ]) {
    if (!titles.has(title.toLowerCase())) titles.set(title.toLowerCase(),title);
  }
  const jobSelect = (label,key,values,selected,placeholder) =>
    `<label>${label}<select name="${key}" required>
      ${placeholder?`<option value="">${placeholder}</option>`:''}${options(values,selected)}
    </select></label>`;
  openDialog(job.id?'Edit vacancy':'Post a job',`<form class="form job-form" data-form="job" data-id="${job.id||''}">
    <fieldset class="job-form-section"><legend>Role details</legend>
      <label>Job title<input name="title" list="job-titles" autocomplete="off" value="${escape(job.title)}"
        required maxlength="100" placeholder="e.g. CCTV Technician"><small>Start typing to find a title, or enter your own.</small></label>
      <datalist id="job-titles">${options([...titles.values()].sort((a,b)=>a.localeCompare(b)))}</datalist>
      ${state.user.role==='admin'?input('Company name','company',job.company,'text','required maxlength="100"'):''}
      <div class="split">
        ${jobSelect('Category','category',categories,job.category,'Choose a category')}
        ${jobSelect('Country','location',countries,job.location,'Choose a country')}
      </div>
      <div class="split">
        ${select('Employment type','type',employmentTypes,job.type)}
        ${input('Closing date','expires',job.expires,'date',`required min="${today()}"`)}
      </div>
    </fieldset>
    <fieldset class="job-form-section"><legend>Salary range</legend>
      <div class="split">
        ${jobSelect('Currency','salaryCurrency',currencies,salary?.currency || defaultCurrency(job.location),'Choose a currency')}
        ${jobSelect('Pay period','salaryPeriod',payPeriods,salary?.period || 'month')}
      </div>
      <div class="split">
        ${input('Minimum pay','salaryMin',salary?.min,'number','required min="0.01" max="999999999.99" step="0.01" inputmode="decimal" placeholder="e.g. 4000"')}
        ${input('Maximum pay','salaryMax',salary?.max,'number','required min="0.01" max="999999999.99" step="0.01" inputmode="decimal" placeholder="e.g. 6000"')}
      </div>
    </fieldset>
    <fieldset class="job-form-section"><legend>About the job</legend>
      ${textarea('Job description','description',job.description,'required maxlength="4000" placeholder="Describe the work and day-to-day responsibilities."')}
      ${textarea('Requirements','requirements',job.requirements,'required maxlength="3000" placeholder="List the essential skills, experience or qualifications."')}
    </fieldset>
    ${state.user.role==='admin'?select('Publication','status',['Publish now','Save for review'],job.status==='live'||!job.id?'Publish now':'Save for review'):'<p class="dialog-text">An admin reviews vacancies before publication.</p>'}
    ${errorMarkup}${submit(state.user.role==='admin'?'Save vacancy':'Submit for review')}</form>`);
  dialog.querySelector('[name="location"]').dataset.previousCountry = job.location || '';
}
async function filePayload(file) {
  if (file.size > state.uploadLimitMb*1024*1024) throw new Error(`Select a PDF up to ${state.uploadLimitMb} MB.`);
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve({name:file.name,data:String(reader.result).split(',')[1]});
    reader.onerror = ()=>reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}
async function mutate(path,body,message) {
  await api(path,body);
  notify(message);
  await Promise.all([loadJobs(),renderRoute()]);
}
async function requestApply(id) {
  const job = state.jobs.find(item=>item.id===id);
  if (!job) {
    notify('This vacancy is no longer available.');
    return;
  }
  pendingJob = id;
  if (!state.user) {
    auth('login','Job seeker');
    return;
  }
  if (!state.user.cv) {
    openDialog('Upload your CV',`<p class="dialog-text">Add a PDF CV to your profile to continue applying for ${escape(job.title)}.</p>${button('Open my profile','open-profile',id,'primary')}`);
    return;
  }
  openDialog('Submit application',`<p class="dialog-text">The employer will receive your profile details, email address and current CV.</p>
    <div class="application-context"><strong>${escape(job.title)}</strong><span>${escape(job.company)}</span></div>
    <form class="form" data-form="apply" data-id="${id}">${errorMarkup}${submit('Submit application')}</form>`);
}
document.addEventListener('submit',async event=>{
  const form = event.target;
  if (form.id==='search-form') {
    event.preventDefault();
    state.query = form.elements.query.value.trim();
    state.location = form.elements.location.value.trim();
    scrollJobs();
    return;
  }
  const mode = form.dataset.form;
  if (!mode) return;
  event.preventDefault();
  const submitter = form.querySelector('[type="submit"]');
  if (submitter.disabled) return;
  const errorBox = form.querySelector('.error');
  errorBox.textContent = '';
  submitter.disabled = true;
  const body = Object.fromEntries(new FormData(form));
  try {
    if (mode==='request-password-reset') {
      await api('/password-reset/request',{email:body.email});
      if (form.isConnected) openDialog('Check your email',`
        <p class="dialog-text">If the address matches a Jobzzoo account, a reset link will arrive by email. Check your spam folder or contact support if it does not arrive.</p>
        ${passwordSupport}${button('Back to sign-in','login','','ghost')}`);
      return;
    }
    if (['password-reset','admin-password'].includes(mode)) {
      if (body.password!==body.confirm) throw new Error('The new passwords do not match.');
      if (mode==='admin-password') {
        await api('/admin/password',{current:body.current,password:body.password});
        state.user = null;
        state.data = {};
        await renderRoute();
        auth('admin-login');
      } else {
        await api('/password-reset',{token:resetToken,password:body.password});
        resetToken = '';
        if (state.user) dialog.close();
        else auth('login');
      }
      notify('Password updated. You can sign in with your new password.');
      return;
    }
    if (mode==='issue-password-reset') {
      const reset = await api('/users/'+form.dataset.id+'/password-reset',{});
      const url = new URL(reset.path,location.origin).href;
      openDialog('Password reset link',`<p class="dialog-text">Send this link only to <strong>${escape(reset.email)}</strong>. It expires in 30 minutes and can be used once.</p>
        <label class="form">Reset link<input type="text" value="${escape(url)}" readonly></label>`);
      return;
    }
    if (['login','register','admin-login'].includes(mode)) {
      if (mode==='register') body.role = body.role==='Recruiter'?'recruiter':'seeker';
      if (mode==='admin-login') body.adminOnly = true;
      state.user = (await api(mode==='register'?'/register':'/login',body)).user;
      const job = pendingJob;
      pendingJob = null;
      dialog.close();
      renderHeader();
      if (job && state.user.role==='seeker') await requestApply(job);
      else {
        if (job) notify('A job seeker account is required to apply.');
        state.tab = '';
        goDashboard();
      }
    }
    if (mode==='profile') {
      if (body.file?.size) body.file = await filePayload(body.file);
      else delete body.file;
      state.user = (await api('/profile',body)).user;
      notify(state.user.role==='recruiter'?'Company details saved.':'Profile saved.');
      renderDashboard();
      await loadJobs();
      if (state.resumeJob && state.user.cv) {
        const job = state.resumeJob;
        state.resumeJob = null;
        await requestApply(job);
      }
    }
    if (mode==='verification-identity' || mode==='verification-licence') {
      const identity = mode==='verification-identity';
      const endpoint = identity?'identity':'trade-license';
      body.file = await filePayload(body.file);
      state.user = (await api('/recruiter/verification/'+endpoint,body)).user;
      notify(state.user.verification==='pending'?'Documents submitted for admin review.':
        identity?'Identity document saved. Next, upload the trade licence.':'Trade licence saved.');
      if (form.isConnected) {
        renderDashboard();
        $('#licence-step')?.focus();
      }
      await loadJobs();
    }
    if (mode==='job') {
      if (body.status) body.status = body.status==='Publish now'?'live':'pending';
      await api('/jobs'+(form.dataset.id?'/'+form.dataset.id:''),body);
      dialog.close();
      state.tab = 'Job postings';
      notify(state.user.role==='admin'?'Vacancy saved.':'Vacancy submitted for review.');
      await Promise.all([loadJobs(),renderRoute()]);
    }
    if (mode==='apply') {
      await api('/jobs/'+form.dataset.id+'/apply',{});
      pendingJob = null;
      dialog.close();
      notify('Application submitted.');
      state.tab = 'My applications';
      goDashboard();
    }
    if (mode==='applicant') {
      await api('/applications/'+form.dataset.id,{status:body.status});
      dialog.close();
      notify('Application status updated.');
      await renderRoute();
    }
  } catch (error) { errorBox.textContent = error.message; }
  finally { submitter.disabled = false; }
});
document.addEventListener('click',async event=>{
  const target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.tab) { state.tab = target.dataset.tab; renderDashboard(); return; }
  if (target.dataset.category || target.dataset.location) {
    if (target.dataset.category) {
      state.category = target.dataset.category===state.category?'':target.dataset.category;
    } else {
      state.location = target.closest('.popular') && target.dataset.location===state.location?'':target.dataset.location;
      $('#search-form').elements.location.value = state.location;
    }
    scrollJobs();
    return;
  }
  const action = target.dataset.action;
  if (!action) return;
  const id = Number(target.dataset.id);
  try {
    switch (action) {
      case 'login': auth('login'); break;
      case 'forgot-password': forgotPassword(); break;
      case 'admin-password': passwordForm(true); break;
      case 'issue-password-reset': {
        const account = state.data.users?.find(user=>user.id===id && user.active);
        if (!account) break;
        openDialog('Create password reset link',`<p class="dialog-text">Confirm the request came from ${escape(account.email)}. A new link replaces any earlier link.</p>
          <form class="form" data-form="issue-password-reset" data-id="${id}">${errorMarkup}${submit('Create reset link')}</form>`);
        break;
      }
      case 'admin-login': if (adminPage && !state.user) auth('admin-login'); break;
      case 'register': auth('register'); break;
      case 'recruiter-register': auth('register','Recruiter'); break;
      case 'employers': employerEntry(); break;
      case 'dashboard': goDashboard(); break;
      case 'close-dialog': dismissDialog(); break;
      case 'details': details(state.jobs.find(job=>job.id===id)); break;
      case 'toggle-categories': {
        const expanded = target.closest('.categories').classList.toggle('expanded');
        target.setAttribute('aria-expanded',String(expanded));
        break;
      }
      case 'apply': await requestApply(id); break;
      case 'open-profile':
        pendingJob = null;
        state.resumeJob = id;
        dialog.close();
        state.tab = 'My profile';
        goDashboard();
        break;
      case 'reload': await loadJobs(); break;
      case 'view-all': state.query = state.location = state.category = ''; $('#search-form').reset(); scrollJobs(); break;
      case 'logout':
        await api('/logout',{});
        state.user = null; state.data = {}; state.tab = ''; state.resumeJob = null; pendingJob = null;
        if (dialog.open) dialog.close();
        $('#dashboard').replaceChildren();
        if (!adminPage) location.hash = 'home';
        renderRoute();
        notify('You’re logged out.');
        break;
      case 'edit-job': jobEditor(state.data.jobs?.find(job=>job.id===id)); break;
      case 'applicant-status': {
        const application = state.data.applications.find(item=>item.id===id);
        openDialog('Update application status',`<form class="form" data-form="applicant" data-id="${id}">
          ${select('Status','status',statuses,application.status)}${errorMarkup}${submit('Save status')}</form>`);
        break;
      }
      default:
        if (action.startsWith('job-')) await mutate('/jobs/'+id+'/status',{status:action.slice(4)},'Job status updated.');
        if (action.startsWith('user-')) {
          const accountAction = action.slice(5);
          const body = {action:accountAction};
          if (accountAction==='approve' || accountAction==='reject') {
            const account = state.data.users.find(item=>item.id===id);
            if (account.identity_document && account.trade_license) {
              body.identityDocument = account.identity_document;
              body.tradeLicense = account.trade_license;
            }
          }
          await mutate('/users/'+id,body,'Account updated.');
        }
    }
  } catch (error) { notify(error.message); }
});
dialog.addEventListener('cancel',event=>{
  if (!pendingJob) return;
  event.preventDefault();
  dismissDialog();
});
$('#sort').addEventListener('change',renderHome);
dialog.addEventListener('change',event=>{
  const field = event.target;
  const form = field.form;
  if (form?.dataset.form!=='job') return;
  if (field.name==='location') {
    const currency = form.elements.salaryCurrency;
    if (!currency.value || currency.value===defaultCurrency(field.dataset.previousCountry)) {
      currency.value = defaultCurrency(field.value);
    }
    field.dataset.previousCountry = field.value;
  }
  if (field.name==='title' && !form.elements.category.value) {
    const title = field.value.trim().toLowerCase();
    const matches = categories.filter(category=>categoryTitles[category].some(item=>item.toLowerCase()===title));
    if (matches.length===1) form.elements.category.value = matches[0];
  }
});
window.addEventListener('hashchange',renderRoute);
renderHeader();
renderHome();
if (adminPage) $('#home').hidden = true;
const sessionTask = api('/session').then(session=>{
  state.demo = session.demo;
  state.uploadLimitMb = session.uploadLimitMb ?? 5;
  state.policyVersion = session.policyVersion;
  state.passwordResetEmailAvailable = session.passwordResetEmailAvailable;
  state.user = session.user;
  sessionLoaded = true;
  renderHome();
  return renderRoute();
}).catch(error=>notify(error.message));
await Promise.all([sessionTask,adminPage ? null : loadJobs()]);
const accountParams = new URLSearchParams(location.search);
const accountMode = accountParams.get('account');
if (!adminPage && accountParams.get('recovery')==='1') {
  resetToken = /^#reset=([a-f0-9]{64})$/.exec(location.hash)?.[1] ?? '';
  history.replaceState(null,'',location.pathname+location.search);
  if (resetToken) passwordForm();
  else openDialog('Reset link unavailable',`<p class="dialog-text">Open the link from your reset email again, or request a new one.</p>${button('Forgot password?','forgot-password','','ghost')}`);
} else if (!adminPage && sessionLoaded && !state.user && ['login','register'].includes(accountMode)) {
  const job = Number(accountParams.get('job'));
  if (state.jobs.some(item=>item.id===job)) pendingJob = job;
  auth(accountMode,accountParams.get('recruiter')==='1'?'Recruiter':'Job seeker');
}
