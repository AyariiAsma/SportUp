import nodemailer from 'nodemailer';

export type MailLocale = 'en' | 'fr' | 'ar';

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendPasswordResetParams {
  to: string;
  name?: string;
  code: string;
  locale?: MailLocale;
  isGoogleOnly?: boolean;
  expiresInMinutes?: number;
}

type MailTransportFn = (msg: SendMailOptions) => Promise<void>;

let testMailTransport: MailTransportFn | null = null;

/**
 * Overrides email delivery in automated tests without external network calls.
 */
export function setMailTransportForTests(transport: MailTransportFn | null): void {
  testMailTransport = transport;
}

/**
 * Resolves supported locale ('en' | 'fr' | 'ar') from explicit input or Accept-Language header.
 */
export function resolveMailLocale(explicit?: string | null, acceptLanguage?: string | null): MailLocale {
  const candidate = (explicit || acceptLanguage || '').toLowerCase();
  if (candidate.startsWith('fr') || candidate.includes('fr')) return 'fr';
  if (candidate.startsWith('ar') || candidate.includes('ar')) return 'ar';
  return 'en';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface ResetCopy {
  subject: string;
  greeting: string;
  intro: string;
  googleNotice: string;
  codeLabel: string;
  expiryNote: string;
  ignoreNote: string;
  dir: 'ltr' | 'rtl';
}

function getPasswordResetCopy(
  locale: MailLocale,
  name: string,
  expiresInMinutes: number,
  isGoogleOnly: boolean
): ResetCopy {
  const safeName = name.trim() || 'Athlete';

  if (locale === 'fr') {
    return {
      subject: isGoogleOnly
        ? 'SportUp — Connexion Google & code de mot de passe'
        : 'SportUp — Code de réinitialisation du mot de passe',
      greeting: `Bonjour ${safeName},`,
      intro: isGoogleOnly
        ? 'Vous avez demandé la réinitialisation de votre mot de passe SportUp.'
        : 'Utilisez le code ci-dessous pour réinitialiser votre mot de passe SportUp :',
      googleNotice:
        'Votre compte utilise actuellement Google Sign-In (aucun mot de passe requis). Vous pouvez continuer à vous connecter avec Google, ou utiliser le code ci-dessous si vous souhaitez définir un mot de passe :',
      codeLabel: 'Votre code à 6 chiffres',
      expiryNote: `Ce code expire dans ${expiresInMinutes} minutes et ne peut être utilisé qu’une seule fois.`,
      ignoreNote: 'Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer cet e-mail.',
      dir: 'ltr',
    };
  }

  if (locale === 'ar') {
    return {
      subject: isGoogleOnly
        ? 'SportUp — تسجيل الدخول عبر Google ورمز تعيين كلمة المرور'
        : 'SportUp — رمز إعادة تعيين كلمة المرور',
      greeting: `مرحباً ${safeName}،`,
      intro: isGoogleOnly
        ? 'لقد طلبت إعادة تعيين كلمة المرور لحسابك في SportUp.'
        : 'استخدم الرمز التالي لإعادة تعيين كلمة المرور لحسابك في SportUp:',
      googleNotice:
        'حسابك مرتبط حالياً بتسجيل الدخول عبر Google (لا يتطلب كلمة مرور). يمكنك المتابعة عبر زر Google، أو استخدام هذا الرمز إذا أردت تعيين كلمة مرور أيضاً:',
      codeLabel: 'رمز التحقق المكون من 6 أرقام',
      expiryNote: `تنتهي صلاحية هذا الرمز خلال ${expiresInMinutes} دقائق ويُستخدم مرة واحدة فقط.`,
      ignoreNote: 'إذا لم تطلب ذلك، يمكنك تجاهل هذا البريد بأمان.',
      dir: 'rtl',
    };
  }

  return {
    subject: isGoogleOnly
      ? 'SportUp — Google Sign-In & Password Setup Code'
      : 'SportUp — Password Reset Code',
    greeting: `Hi ${safeName},`,
    intro: isGoogleOnly
      ? 'We received a password reset request for your SportUp account.'
      : 'Enter the 6-digit verification code below to reset your SportUp password:',
    googleNotice:
      'Your account was created with Google Sign-In and has no password yet. You can continue signing in with Google, or use this code below if you would like to set a password as well:',
    codeLabel: 'Your 6-digit verification code',
    expiryNote: `This code expires in ${expiresInMinutes} minutes and can only be used once.`,
    ignoreNote: 'If you did not request this, you can safely ignore this email.',
    dir: 'ltr',
  };
}

export function buildPasswordResetTemplate(params: SendPasswordResetParams): {
  subject: string;
  html: string;
  text: string;
} {
  const locale = params.locale || 'en';
  const expires = params.expiresInMinutes ?? 10;
  const isGoogleOnly = Boolean(params.isGoogleOnly);
  const copy = getPasswordResetCopy(locale, params.name || '', expires, isGoogleOnly);

  const safeGreeting = escapeHtml(copy.greeting);
  const safeIntro = escapeHtml(copy.intro);
  const safeGoogleNotice = escapeHtml(copy.googleNotice);
  const safeCodeLabel = escapeHtml(copy.codeLabel);
  const safeExpiry = escapeHtml(copy.expiryNote);
  const safeIgnore = escapeHtml(copy.ignoreNote);
  const safeCode = escapeHtml(params.code);

  const googleSectionHtml = isGoogleOnly
    ? `<div style="background:#202F48;border-left:4px solid #FF6B35;padding:12px 14px;border-radius:8px;margin:14px 0;color:#E0E1DD;font-size:14px;line-height:1.5;">${safeGoogleNotice}</div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="${locale}" dir="${copy.dir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(copy.subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#0A1522;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#FFFFFF;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#0D1B2A;border:1px solid #223147;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:24px 28px;background-color:#132338;border-bottom:1px solid #223147;">
        <span style="font-size:22px;font-weight:800;letter-spacing:0.4px;color:#FF6B35;">SportUp</span>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;direction:${copy.dir};text-align:${copy.dir === 'rtl' ? 'right' : 'left'};">
        <p style="margin:0 0 12px;font-size:16px;font-weight:600;color:#FFFFFF;">${safeGreeting}</p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#CBD5E1;">${safeIntro}</p>
        ${googleSectionHtml}
        <p style="margin:18px 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:0.8px;color:#94A3B8;font-weight:700;">${safeCodeLabel}</p>
        <div style="background-color:#1B263B;border:1.5px solid #FF6B35;border-radius:12px;padding:18px;text-align:center;margin:0 0 18px;">
          <span style="font-size:34px;font-weight:800;letter-spacing:8px;color:#FFFFFF;font-family:monospace;">${safeCode}</span>
        </div>
        <p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:#CBD5E1;">${safeExpiry}</p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#94A3B8;">${safeIgnore}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background-color:#0A1522;border-top:1px solid #223147;font-size:12px;color:#64748B;text-align:center;">
        SportUp Community · Discover. Create. Join.
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    copy.greeting,
    '',
    copy.intro,
    ...(isGoogleOnly ? ['', copy.googleNotice] : []),
    '',
    `${copy.codeLabel}: ${params.code}`,
    '',
    copy.expiryNote,
    copy.ignoreNote,
  ].join('\n');

  return { subject: copy.subject, html, text };
}

function getMailFrom(): string {
  const configured = process.env.MAIL_FROM?.trim();
  if (configured) return configured;
  return 'SportUp <onboarding@resend.dev>';
}

export interface MailDiagnosticStatus {
  configured: boolean;
  mode: 'smtp' | 'brevo' | 'resend' | 'none';
  from: string;
  sandboxSender: boolean;
}

function cleanEnv(value?: string): string {
  if (!value) return '';
  return value.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

/**
 * Safe diagnostic summary for startup logs and admin health checks (never leaks credentials).
 */
export function getMailDiagnosticStatus(): MailDiagnosticStatus {
  const smtpHost = cleanEnv(process.env.SMTP_HOST);
  const providerKey = cleanEnv(process.env.MAIL_PROVIDER_KEY);
  const from = cleanEnv(getMailFrom());

  const mode: MailDiagnosticStatus['mode'] = smtpHost
    ? 'smtp'
    : providerKey.startsWith('xkeysib-')
      ? 'brevo'
      : providerKey
        ? 'resend'
        : 'none';

  return {
    configured: mode !== 'none',
    mode,
    from,
    sandboxSender: from.includes('onboarding@resend.dev'),
  };
}

export class MailProviderNotConfiguredError extends Error {
  statusCode = 503;

  constructor(message = 'Mail provider is not configured (set MAIL_PROVIDER_KEY or SMTP_HOST).') {
    super(message);
    this.name = 'MailProviderNotConfiguredError';
  }
}

function parseFromHeader(fromHeader: string): { name?: string; email: string } {
  const match = fromHeader.match(/^(.*)<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^"|"$/g, '') || undefined,
      email: match[2].trim(),
    };
  }
  return { email: fromHeader.trim() };
}

export async function sendMail(msg: SendMailOptions): Promise<void> {
  if (testMailTransport) {
    await testMailTransport(msg);
    return;
  }

  const from = cleanEnv(getMailFrom());
  const providerKey = cleanEnv(process.env.MAIL_PROVIDER_KEY);
  const smtpHost = cleanEnv(process.env.SMTP_HOST);

  if (smtpHost) {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure: port === 465,
      auth:
        process.env.SMTP_USER || providerKey
          ? {
              user: process.env.SMTP_USER || 'apikey',
              pass: process.env.SMTP_PASS || providerKey || '',
            }
          : undefined,
    });

    try {
      await transporter.sendMail({
        from,
        to: msg.to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      });
      return;
    } catch (err: any) {
      console.error('[Mailer] SMTP delivery failed:', {
        host: smtpHost,
        port,
        to: msg.to,
        error: err?.message || String(err),
      });
      throw err;
    }
  }

  if (!providerKey) {
    console.error(
      `[Mailer] Delivery aborted: MAIL_PROVIDER_KEY and SMTP_HOST are not configured. Email "${msg.subject}" to ${msg.to} was NOT sent.`
    );
    throw new MailProviderNotConfiguredError();
  }

  if (from.includes('onboarding@resend.dev')) {
    console.warn(
      '[Mailer] Using Resend sandbox sender onboarding@resend.dev. In Resend sandbox mode, emails can only be delivered to your verified Resend account email until you verify a domain (SPF/DKIM) and update MAIL_FROM.'
    );
  }

  // Brevo REST API keys start with xkeysib-
  if (providerKey.startsWith('xkeysib-')) {
    const sender = parseFromHeader(from);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': providerKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
        to: [{ email: msg.to }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[Mailer] Brevo API error:', { status: res.status, body: errBody });
      throw new Error(`Brevo API error (${res.status}): ${errBody}`);
    }
    return;
  }

  // Default: Resend HTTPS API
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${providerKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error('[Mailer] Resend API error:', { status: res.status, from, to: msg.to, body: errBody });
    throw new Error(`Resend API error (${res.status}): ${errBody}`);
  }
}

export async function sendPasswordResetEmail(params: SendPasswordResetParams): Promise<void> {
  const { subject, html, text } = buildPasswordResetTemplate(params);
  await sendMail({ to: params.to, subject, html, text });
}
