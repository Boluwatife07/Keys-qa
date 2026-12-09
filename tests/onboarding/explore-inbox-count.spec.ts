import { test } from '@playwright/test';
import { ImapFlow } from 'imapflow';
import { inboxEmail, needsInbox } from '../helpers/inbox';

/**
 * Explore mode only: counts every KEYS email the QA inbox received on a given day
 * (INBOX_COUNT_DAY, YYYY-MM-DD in UTC; default yesterday), by subject and by hour.
 */
test('EXPLORE Inbox count: emails per day @explore', async () => {
  needsInbox();
  const day = process.env.INBOX_COUNT_DAY || new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const start = new Date(`${day}T00:00:00Z`);
  const end = new Date(start.getTime() + 86400_000);
  const client = new ImapFlow({
    host: 'imap.gmail.com', port: 993, secure: true, logger: false,
    auth: { user: inboxEmail, pass: (process.env.KEYS_INBOX_APP_PASSWORD || '').replace(/\s+/g, '') },
  });
  await client.connect();
  const lock = await client.getMailboxLock('[Gmail]/All Mail');
  const bySubject: Record<string, number> = {};
  const byHour: Record<string, number> = {};
  const addresses = new Set<string>();
  let total = 0;
  try {
    const uids = (await client.search({ since: new Date(start.getTime() - 86400_000) }, { uid: true })) || [];
    for (const uid of uids) {
      const m = await client.fetchOne(String(uid), { envelope: true, internalDate: true }, { uid: true });
      if (!m) continue;
      const when = new Date(m.internalDate as Date);
      if (when < start || when >= end) continue;
      const to = (m.envelope?.to || []).map((a) => a.address || '').join(',');
      if (!to.includes('+qa-')) continue;
      total++;
      const subject = m.envelope?.subject || '(no subject)';
      bySubject[subject] = (bySubject[subject] || 0) + 1;
      const hour = when.toISOString().slice(11, 13);
      byHour[hour] = (byHour[hour] || 0) + 1;
      addresses.add(to.toLowerCase());
    }
  } finally { lock.release(); }
  await client.logout();
  console.log(`\nINBOX COUNT for ${day} (UTC): ${total} test emails to ${addresses.size} addresses`);
  console.log('By subject:');
  for (const [s, n] of Object.entries(bySubject)) console.log(`  ${n}  "${s}"`);
  console.log('By hour (UTC):');
  for (const h of Object.keys(byHour).sort()) console.log(`  ${h}:00  ${byHour[h]}`);
});
