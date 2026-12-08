import { test } from '@playwright/test';
import { ImapFlow } from 'imapflow';
import { inboxEmail, needsInbox } from '../helpers/inbox';

/** Explore mode only: lists the newest emails in the QA inbox (time, to, subject) to check codes are arriving. */
test('EXPLORE Inbox check: newest emails @explore', async () => {
  needsInbox();
  const client = new ImapFlow({
    host: 'imap.gmail.com', port: 993, secure: true, logger: false,
    auth: { user: inboxEmail, pass: (process.env.KEYS_INBOX_APP_PASSWORD || '').replace(/\s+/g, '') },
  });
  await client.connect();
  for (const box of ['INBOX', '[Gmail]/Spam', '[Gmail]/All Mail']) {
    const lock = await client.getMailboxLock(box).catch(() => null);
    if (!lock) { console.log(`${box}: cannot open`); continue; }
    try {
      const status = client.mailbox && typeof client.mailbox !== 'boolean' ? client.mailbox.exists : 0;
      console.log(`\n${box}: ${status} messages`);
      const uids = ((await client.search({ since: new Date(Date.now() - 36 * 3600_000) }, { uid: true })) || []).sort((a, b) => b - a).slice(0, 12);
      for (const uid of uids) {
        const m = await client.fetchOne(String(uid), { envelope: true, internalDate: true }, { uid: true });
        if (!m) continue;
        const to = (m.envelope?.to || []).map((a) => a.address).join(',').replace(/^[^+]*\+/, '+');
        console.log(`  ${new Date(m.internalDate as Date).toISOString()}  to ${to}  "${m.envelope?.subject}"`);
      }
    } finally { lock.release(); }
  }
  await client.logout();
});
