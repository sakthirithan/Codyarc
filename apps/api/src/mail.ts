import { createTransport } from 'nodemailer'
import type { Config } from './config.js'
import type { SendCode } from './registration.js'
export function mailer(c: Config): SendCode {
  const transport = createTransport({
    host: c.SMTP_HOST,
    port: c.SMTP_PORT,
    secure: c.SMTP_PORT === 465,
    requireTLS: c.NODE_ENV === 'production' || Boolean(c.SMTP_USER),
    auth: c.SMTP_USER ? { user: c.SMTP_USER, pass: c.SMTP_PASSWORD } : undefined,
    connectionTimeout: 6000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return async (to, code, purpose) => {
    await transport.sendMail({
      from: c.EMAIL_FROM,
      to,
      subject: purpose ? 'Reset your CodyArc password' : 'Verify your CodyArc registration',
      text: purpose
        ? 'Your CodyArc password reset code expires in 15 minutes.\n\n' +
          code +
          '\n\nOnly enter this code in CodyArc. If you did not ask to reset your password, ignore this message.'
        : 'Your CodyArc registration code expires in 15 minutes.\n\n' +
          code +
          '\n\nOnly enter this code in CodyArc. Ignore this message if you did not request it. Existing passwords cannot be changed by registration.',
    })
  }
}
