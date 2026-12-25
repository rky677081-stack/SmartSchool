const nodemailer = require('nodemailer');

const REQUIRED_SMTP_VARS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'];

function getMissingSmtpVars() {
  return REQUIRED_SMTP_VARS.filter((key) => !process.env[key] || !String(process.env[key]).trim());
}

function isEmailConfigured() {
  return getMissingSmtpVars().length === 0;
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function sendPasswordResetEmail({ to, fullName, resetUrl, expiresMinutes }) {
  const missing = getMissingSmtpVars();
  if (missing.length > 0) {
    const err = new Error(`Email service is not configured. Missing: ${missing.join(', ')}`);
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const transporter = createTransporter();
  const safeName = fullName || 'SmartSchool User';

  await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to,
    subject: 'SmartSchool — Password Reset Request',
    text: [
      `Hello ${safeName},`,
      '',
      'We received a request to reset your SmartSchool account password.',
      `Use the link below within ${expiresMinutes} minutes (single use only):`,
      resetUrl,
      '',
      'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n'),
    html: `
      <div style="font-family: Segoe UI, Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 520px;">
        <h2 style="color: #2563eb;">SmartSchool Password Reset</h2>
        <p>Hello ${safeName.replace(/[<>&]/g, '')},</p>
        <p>We received a request to reset your SmartSchool account password. This link expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">Reset Password</a>
        </p>
        <p style="font-size: 13px; color: #64748b;">If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });
}

module.exports = {
  getMissingSmtpVars,
  isEmailConfigured,
  sendPasswordResetEmail,
};
