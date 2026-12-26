import { randomBytes } from 'node:crypto';

const regions = new Set(['IN','AE','SA','QA','OM','BH','KW']);

export function canEnableFeedAds(req, url, hosted) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return hosted && /^(?:www\.)?jobzzoo\.com$/i.test(host ?? '') &&
    url.pathname === '/' && !url.search &&
    !/(?:^|;\s*)(?:__Host-)?tk=/.test(req.headers.cookie ?? '') &&
    regions.has(req.headers['x-vercel-ip-country']);
}

export function enableFeedAds(res, html) {
  const nonce = randomBytes(18).toString('base64');
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Security-Policy',[
    "default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    "form-action 'none'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval' https:`,
    "style-src 'self' 'unsafe-inline' https:", "font-src 'self' https: data:",
    "img-src 'self' https: data:", "frame-src https:", "connect-src 'self' https:"
  ].join('; '));
  return html.replace('<script type="module" src="/app.js">',`<script type="module" src="/app.js" nonce="${nonce}" data-feed-ads>`);
}
