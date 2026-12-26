const productionOrigin = 'https://www.jobzzoo.com';

export function resetEmailConfig({ hosted, demo }) {
  const key = process.env.BREVO_API_KEY?.trim();
  const from = process.env.PASSWORD_RESET_FROM?.trim();
  if (!key || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from ?? '') ||
      demo || (hosted && process.env.VERCEL_ENV !== 'production')) return null;
  const origin = hosted ? productionOrigin : process.env.APP_ORIGIN;
  if (!origin) return null;
  const url = URL.parse(origin);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== origin) return null;
  return { key, from, origin };
}

export async function sendResetEmail({ key, from, origin }, email, path) {
  const link = new URL(path, origin).href;
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': key,
      'Content-Type': 'application/json'
    },
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
    body: JSON.stringify({
      sender: { name:'Jobzzoo', email:from },
      to: [{ email }],
      subject: 'Reset your Jobzzoo password',
      textContent: `Open this link to set a new Jobzzoo password:\n\n${link}\n\nThis link expires in 30 minutes and can be used once. If you did not request a reset, you can ignore this email.`
    })
  });
  void response.body?.cancel().catch(() => {});
  return response.status;
}
