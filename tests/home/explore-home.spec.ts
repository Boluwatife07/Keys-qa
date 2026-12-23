import { Page, test } from '@playwright/test';
import fs from 'fs';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedMember, skipTour } from '../helpers/pool';
import { parkedVerified } from '../helpers/verified';

/**
 * Explore mode only: Home feed, post composer, poll composer, post options, like/comment/reply,
 * and what an unverified resident sees. Uses the parked residents; everything posted is deleted.
 */

const MARK = 'QA automated test, deleted straight away';

async function show(page: Page, label: string) {
  await page.waitForTimeout(1_200);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
  fs.mkdirSync('screens', { recursive: true });
  await page.screenshot({ path: `screens/hom-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, fullPage: false });
}
async function tap(page: Page, name: RegExp | string, scope = page.locator('body')) {
  const t = scope.getByRole('button', { name }).or(scope.getByRole('link', { name })).or(scope.getByRole('menuitem', { name })).or(scope.getByRole('tab', { name })).first();
  if (!(await t.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false))) { console.log(`NOT FOUND: ${name}`); return false; }
  return t.click({ timeout: 5_000 }).then(() => true).catch((e) => { console.log(`CLICK FAILED ${name}: ${String(e).slice(0, 100)}`); return false; });
}
const fields = async (page: Page, label: string) => {
  for (const f of await page.locator('input:visible, textarea:visible, select:visible, [contenteditable=true]:visible').all()) {
    console.log(`FIELD ${label}: tag=${await f.evaluate((e) => e.tagName)} name=${await f.getAttribute('name')} type=${await f.getAttribute('type')} placeholder=${await f.getAttribute('placeholder')} maxlength=${await f.getAttribute('maxlength')} accept=${await f.getAttribute('accept')}`);
  }
  for (const f of await page.locator('input[type=file]').all()) console.log(`FILE ${label}: accept=${await f.getAttribute('accept')} multiple=${await f.getAttribute('multiple')}`);
};

test('EXPLORE Home feed, posts, polls (everything deleted) @explore', async ({ browser }) => {
  needsInbox();
  test.setTimeout(14 * 60_000);
  const log = (p: Page) => p.on('response', async (r) => {
    if (/app\.keyscommunity\.co\.uk\/api\//.test(r.url()) && r.request().method() !== 'GET') {
      console.log(`API ${r.request().method()} ${r.status()} ${r.url().replace(/^https:\/\/[^/]+/, '').slice(0, 90)} ${(await r.text().catch(() => '')).slice(0, 200)}`);
    }
  });

  // B: verified poster
  const b = await (await browser.newContext()).newPage();
  b.setDefaultTimeout(8_000);
  log(b);
  await parkedVerified(b, 'member-cards');
  await b.goto('/home/feed');
  await skipTour(b);
  await show(b, 'feed');
  await tap(b, /^Create post$/);
  await show(b, 'composer');
  await fields(b, 'composer');
  for (const name of [/^Everyone/, /schedule|clock/i]) {
    if (await tap(b, name, b.getByRole('dialog').last())) { await show(b, `composer ${name}`); await b.keyboard.press('Escape'); }
  }
  const dialogButtons = await b.getByRole('dialog').last().getByRole('button').allTextContents().catch(() => []);
  const dialogLabels = await b.getByRole('dialog').last().getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))).catch(() => []);
  console.log(`COMPOSER BUTTONS ${JSON.stringify(dialogButtons)} LABELS ${JSON.stringify(dialogLabels)}`);
  await b.locator('textarea[name="content"]').fill(`${MARK} (post)`);
  await show(b, 'composer filled');
  await b.getByRole('dialog').last().getByRole('button', { name: 'Post', exact: true }).click();
  await show(b, 'after posting');
  await b.goto('/home/feed');
  await show(b, 'feed with my post');
  const myPost = b.locator('article').filter({ hasText: `${MARK} (post)` }).first();
  console.log(`ARTICLES ${await b.locator('article').count()}`);
  await myPost.getByRole('button', { name: 'Post options' }).first().click().catch(() => console.log('NO options button on my post'));
  await show(b, 'my post options');
  await b.keyboard.press('Escape');
  const href = await myPost.locator('a[href^="/home/posts/"]').first().getAttribute('href').catch(() => null);
  if (!href) throw new Error('my post was not found in the Feed');
  await b.goto(href);
  await show(b, 'my post detail');
  const postUrl = b.url();
  console.log(`POST URL ${postUrl}`);

  // C: second verified resident likes, comments; sees options on others' post
  const c = await (await browser.newContext()).newPage();
  c.setDefaultTimeout(8_000);
  log(c);
  await parkedVerified(c, 'member-c');
  // Undo the like left on a test welcome post by the first explore run
  await c.goto('/home/posts/56a5152d-a17e-45d8-805d-9d6b5b887cee');
  await skipTour(c);
  const like = c.getByRole('button', { name: /^Like/ }).first();
  console.log(`OLD LIKE pressed=${await like.getAttribute('aria-pressed')} text=${await like.textContent()}`);
  await show(c, 'old liked post');
  if ((await like.getAttribute('aria-pressed')) === 'true') { await like.click(); await show(c, 'old post unliked'); }
  await c.goto(postUrl);
  await skipTour(c);
  await show(c, 'c sees post');
  await tap(c, /^Like/);
  await show(c, 'c liked');
  const comment = c.locator('textarea:visible, input[placeholder*=comment i]:visible, [contenteditable=true]:visible').first();
  if (await comment.isVisible().catch(() => false)) {
    await comment.fill(`${MARK} (comment)`);
    await tap(c, /^(Send|Post|Comment)$/);
    await show(c, 'c commented');
  }
  await c.getByRole('button', { name: 'Post options' }).first().click().catch(() => console.log('NO options button on others post'));
  await show(c, 'others post options');
  await c.keyboard.press('Escape');

  // A: unverified tries to like and to create
  const a = await (await browser.newContext()).newPage();
  a.setDefaultTimeout(8_000);
  await parkedMember(a, 'member');
  await a.goto(postUrl);
  await skipTour(a);
  await tap(a, /^Like/); await show(a, 'unverified like');
  await a.keyboard.press('Escape');
  await a.goto('/home/feed'); await skipTour(a); await tap(a, /^Create post$/); await show(a, 'unverified create post');
  await a.keyboard.press('Escape');

  // B: replies, then the poll composer, then notifications
  await b.goto(postUrl);
  await show(b, 'b post with comment');
  await tap(b, /^Reply/); await show(b, 'b reply box');
  await b.goto('/home/feed'); await skipTour(b);
  console.log(`POLL ENTRY POINTS: ${JSON.stringify(await b.getByRole('button', { name: /poll/i }).or(b.getByRole('link', { name: /poll/i })).allTextContents())}`);
  await tap(b, /^Create post$/);
  if (await tap(b, /poll/i, b.getByRole('dialog').last())) {
    await show(b, 'poll composer');
    await fields(b, 'poll composer');
    await tap(b, /duration|1 day|days/i); await show(b, 'poll duration');
    await b.keyboard.press('Escape');
    await b.keyboard.press('Escape');
    await show(b, 'poll after escape');
  }
  await b.goto('/notifications'); await show(b, 'b notifications');

  // Clean-up: B deletes the post (and with it the comment)
  await b.goto(postUrl);
  await b.getByRole('button', { name: 'Post options' }).first().click().catch(() => undefined);
  await show(b, 'b options before delete');
  if (await tap(b, /^Delete/)) { await show(b, 'delete confirm'); await tap(b, /^(Delete|Yes, delete)$/, b.getByRole('dialog').last()); await show(b, 'after delete'); }
  await b.goto('/profile'); await show(b, 'b my posts after');
});
