const env = require('../config/env');

/**
 * Pluggable SMS sender for OTPs.
 *   OTP_PROVIDER=dev    → logs the OTP on the server (no SMS is sent)
 *   OTP_PROVIDER=twilio → Twilio Programmable Messaging REST API
 *   OTP_PROVIDER=msg91  → MSG91 OTP API (DLT-registered template required in India)
 */
async function sendOtpSms(phone, code) {
  const provider = env.otp.provider;

  if (provider === 'dev') {
    // eslint-disable-next-line no-console
    console.log(`[otp:dev] OTP for ${phone} is ${code}`);
    return { provider };
  }

  if (provider === 'twilio') {
    const { accountSid, authToken, from } = env.twilio;
    if (!accountSid || !authToken || !from) throw new Error('Twilio is not configured (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER)');
    const body = new URLSearchParams({ To: phone, From: from, Body: `${code} is your EVENLY verification code. It expires in ${Math.round(env.otp.ttlSeconds / 60)} minutes.` });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (!res.ok) throw new Error(`Twilio error ${res.status}`);
    return { provider };
  }

  if (provider === 'msg91') {
    const { authKey, templateId } = env.msg91;
    if (!authKey || !templateId) throw new Error('MSG91 is not configured (MSG91_AUTH_KEY, MSG91_TEMPLATE_ID)');
    const mobile = phone.replace('+', '');
    const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(templateId)}&mobile=${mobile}&otp=${code}`;
    const res = await fetch(url, { method: 'POST', headers: { authkey: authKey, 'Content-Type': 'application/json' } });
    if (!res.ok) throw new Error(`MSG91 error ${res.status}`);
    return { provider };
  }

  throw new Error(`Unknown OTP_PROVIDER "${provider}"`);
}

module.exports = { sendOtpSms };
