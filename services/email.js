/**
 * services/email.js — sends one email. Knows nothing about inquiries.
 *
 * Decisions:
 * - Amazon SES (API v2) in us-east-2, the same region as the rest of the site.
 *   On Elastic Beanstalk the AWS SDK signs requests with the instance role, so
 *   no SMTP password or access key is stored anywhere. The role needs
 *   ses:SendEmail on SRCA's verified domain identity (see docs/email-setup.md).
 * - Off unless EMAIL_FROM is set. A missing setting never breaks the site: the
 *   inquiry is still saved and staff still see it in the CRM; the email is only
 *   skipped and the reason is written to the log.
 * - EMAIL_TRANSPORT picks where mail goes:
 *     ses     (default) Amazon SES
 *     log     print the email to the console instead (laptops, demos)
 *     memory  keep it in `sent` (automated tests)
 *
 * Environment properties:
 *   EMAIL_FROM       e.g. "Solomon Rise & Care <no-reply@srca.2-10.is404.net>"
 *   EMAIL_REPLY_TO   where replies go (default: the office address on the site)
 *   EMAIL_TRANSPORT  ses | log | memory
 *   SES_REGION       default us-east-2
 */
const site = require('../data/site');

const sent = []; // memory transport only
let sesClient;

const settings = () => ({
  from: process.env.EMAIL_FROM || '',
  replyTo: process.env.EMAIL_REPLY_TO || site.contact.email,
  transport: process.env.EMAIL_TRANSPORT || 'ses',
  region: process.env.SES_REGION || 'us-east-2',
});

/** True when emails will actually be handed to a transport. */
const enabled = () => Boolean(settings().from) || settings().transport === 'memory';

/** Keep header values on one line (blocks header injection through names). */
const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

function ses(region) {
  if (!sesClient) {
    // Loaded only when SES is used, so tests and laptops don't need AWS at all.
    const { SESv2Client } = require('@aws-sdk/client-sesv2');
    sesClient = new SESv2Client({ region });
  }
  return sesClient;
}

/**
 * Send { to, subject, text, html }. Resolves to { sent: true, id } or
 * { sent: false, reason }. Throws only when the transport itself fails, so the
 * caller decides whether to log it.
 */
async function send({ to, subject, text, html }) {
  const cfg = settings();
  const message = { from: cfg.from || 'test@localhost', replyTo: cfg.replyTo, to: oneLine(to), subject: oneLine(subject), text, html };
  if (!message.to) return { sent: false, reason: 'no recipient' };

  if (cfg.transport === 'memory') {
    sent.push(message);
    return { sent: true, id: `memory-${sent.length}` };
  }
  if (!cfg.from) return { sent: false, reason: 'EMAIL_FROM is not set' };
  if (cfg.transport === 'log') {
    console.log(`[email] to=${message.to} subject="${message.subject}"\n${text}`);
    return { sent: true, id: 'log' };
  }

  const { SendEmailCommand } = require('@aws-sdk/client-sesv2');
  const out = await ses(cfg.region).send(new SendEmailCommand({
    FromEmailAddress: message.from,
    ReplyToAddresses: message.replyTo ? [message.replyTo] : undefined,
    Destination: { ToAddresses: [message.to] },
    Content: {
      Simple: {
        Subject: { Data: message.subject, Charset: 'UTF-8' },
        Body: {
          Text: { Data: text, Charset: 'UTF-8' },
          ...(html ? { Html: { Data: html, Charset: 'UTF-8' } } : {}),
        },
      },
    },
  }));
  return { sent: true, id: out.MessageId };
}

module.exports = { send, enabled, sent, settings };
