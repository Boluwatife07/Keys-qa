import { test } from '@playwright/test';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';

/**
 * Reads KEYS emails from the QA Gmail inbox (IMAP + app password).
 * Every test signs up with its own "+" address of that inbox, e.g.
 * keysqa+qa-2612080201-signup@gmail.com, so each run is a brand-new email to KEYS.
 */
export const inboxEmail = process.env.KEYS_INBOX_EMAIL || '';
const inboxPassword = (process.env.KEYS_INBOX_APP_PASSWORD || '').replace(/\s+/g, '');

export type Mail = { subject: string; text: string; html: string; date: Date };

export function needsInbox() {
  test.skip(!inboxEmail || !inboxPassword, 'KEYS_INBOX_EMAIL / KEYS_INBOX_APP_PASSWORD are not set');
}

/** A new address on the QA inbox that KEYS has never seen. Starts with "qa-" so test accounts are easy to find. */
export function freshAddress(tag: string): string {
  const [user, domain] = inboxEmail.split('@');
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(2, 14); // yyMMddHHmmss
  const rand = Math.random().toString(36).slice(2, 5);
  return `${user}+qa-${stamp}${rand}-${tag}@${domain}`.toLowerCase();
}

/** The fixed address of the account kept only for the forgot-password test. */
export function resetAccountAddress(): string {
  const [user, domain] = inboxEmail.split('@');
  return `${user}+qa-reset@${domain}`.toLowerCase();
}

/**
 * Waits for the newest email sent to `to` after `since`.
 * Looks in the inbox and in spam, every 5 seconds, for up to `timeoutMs`.
 */
export async function waitForEmail(to: string, since: Date, timeoutMs = 180_000): Promise<Mail> {
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: inboxEmail, pass: inboxPassword },
    logger: false,
  });
  await client.connect();
  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      for (const box of ['INBOX', '[Gmail]/Spam']) {
        const lock = await client.getMailboxLock(box).catch(() => null);
        if (!lock) continue;
        try {
          const uids = (await client.search({ gmraw: `to:${to} newer_than:1d` }, { uid: true })) || [];
          for (const uid of [...uids].sort((a, b) => b - a)) {
            const msg = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
            if (!msg || !msg.source || !msg.internalDate) continue;
            const date = new Date(msg.internalDate);
            if (date.getTime() < since.getTime() - 5_000) continue; // older email, e.g. a code we already used
            const parsed = await simpleParser(msg.source);
            return {
              subject: parsed.subject || '',
              text: parsed.text || '',
              html: typeof parsed.html === 'string' ? parsed.html : '',
              date,
            };
          }
        } finally {
          lock.release();
        }
      }
      await new Promise((r) => setTimeout(r, 5_000));
    }
    throw new Error(`No email to ${to} arrived within ${timeoutMs / 1000}s`);
  } finally {
    await client.logout().catch(() => {});
  }
}

/** Plain text of the email, from the text part or the HTML part with tags removed. */
export function mailText(mail: Mail): string {
  const fromHtml = mail.html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return `${mail.subject} ${mail.text} ${fromHtml}`.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
}

/** The 6-digit code in a sign-up or reset email. */
export function codeFrom(mail: Mail): string {
  const match = mailText(mail).match(/\b(\d{6})\b/);
  if (!match) throw new Error(`No 6-digit code found in email "${mail.subject}"`);
  return match[1];
}

/** Waits for the next code email to `to` sent after `since` and returns the code. */
export async function waitForCode(to: string, since: Date): Promise<string> {
  return codeFrom(await waitForEmail(to, since));
}
