#!/usr/bin/env node
// Create the WhatsApp authentication template used for sign-in codes (docs/auth-otp.md).
//   node --env-file=.env scripts/whatsapp-login-template.mjs           # prints what it would send
//   node --env-file=.env scripts/whatsapp-login-template.mjs --create  # submits it to Meta for approval
// Needs WHATSAPP_WABA_ID and WHATSAPP_ACCESS_TOKEN. Safe to re-run: Meta refuses a duplicate name.
const name = process.env.WHATSAPP_LOGIN_TEMPLATE || 'login_code';
const language = process.env.WHATSAPP_LOGIN_TEMPLATE_LANG || 'en';
const version = process.env.WHATSAPP_API_VERSION || 'v23.0';
const waba = process.env.WHATSAPP_WABA_ID;
const token = process.env.WHATSAPP_ACCESS_TOKEN;

const template = {
  name,
  language,
  category: 'authentication',
  // Never deliver a code later than it is valid (Supabase OTP expiry: 300 s).
  message_send_ttl_seconds: 300,
  components: [
    { type: 'body', add_security_recommendation: true },
    { type: 'footer', code_expiration_minutes: 5 },
    { type: 'buttons', buttons: [{ type: 'otp', otp_type: 'copy_code', text: 'Copy code' }] },
  ],
};

if (!process.argv.includes('--create')) {
  console.log(JSON.stringify(template, null, 2));
  console.log('\nDry run. Add --create to submit it.');
  process.exit(0);
}
if (!waba || !token) {
  console.error('Set WHATSAPP_WABA_ID and WHATSAPP_ACCESS_TOKEN.');
  process.exit(1);
}

const res = await fetch(`https://graph.facebook.com/${version}/${waba}/message_templates`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify(template),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`Meta refused the template (${res.status}):`, body?.error?.message ?? body);
  process.exit(1);
}
console.log(`Submitted "${name}" (${language}): id ${body.id}, status ${body.status}.`);
