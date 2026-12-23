import { expect, Page, test } from '@playwright/test';
import path from 'path';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { bigPng } from '../helpers/images';
import { PASSWORD } from '../helpers/onboarding';
import { parkedMember, poolAddress } from '../helpers/pool';
import { clearBlockAndMute, profileLinkOf } from '../helpers/profiles';

/**
 * Profile & Settings tab, web (PRS-xxx in the test cases workbook).
 * Screens learned from the explorer runs on 23 Dec 2026, checked against the web Figma
 * (Resident WEB Phase 1, "PRF blueprint v1.1"). Release 1 scope follows the test cases
 * (e.g. no Address book or Security in Settings, email notification settings only).
 *
 * Runs every night with two parked residents of Elmhurst Road Neighbours (no code emails):
 *   A = "member" (unverified) does the actions; B = "member-cards" (verified) is the neighbour.
 * Everything changed is undone in the same test (mute, block, theme, language, bio), and a
 * leftover block or mute is cleared before the tests start.
 */

logScreenOnFailure();
test.describe.configure({ mode: 'default' });

const FIX = path.join(__dirname, '..', 'fixtures');
const DEFAULT_BIO = 'Hi neighbours! I am new to the area and excited to meet people nearby.';
const B_NAME = 'Qa Parked';
const B_FIRST = 'Qa';
const CHIDI = '/profile/13f2b4f4-f308-4287-84dd-0840fc1c1607'; // seeded Chair of Elmhurst Road Neighbours (looked at only)

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const toast = (page: Page, text: string | RegExp) => page.getByText(text).first();
/** The last button with this exact name: the one inside the pop-up that is open. */
const popupButton = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).last();

async function openSettings(page: Page, section?: RegExp) {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: /^(Settings|Einstellungen)$/ })).toBeVisible();
  if (section) await button(page, section).first().click();
}

/** Language & Region shows the current language on its button, in any language. */
const languageButton = (page: Page) => button(page, /English UK|English US|Deutsch|British English|American English/).first();

/** Puts the signed-in resident back to English UK (guards against a test that stopped half-way). */
async function ensureEnglishUK(page: Page) {
  await page.goto('/settings');
  await page.waitForTimeout(1_000);
  if ((await page.evaluate(() => document.documentElement.lang)) === 'en-GB') return;
  console.log('LANGUAGE was not English UK: putting it back');
  await languageButton(page).click();
  await page.locator('input[name="language"][value="en-GB"]').check({ force: true });
  await page.locator('input[name="language"]').last().locator('xpath=ancestor::*[.//button][1]').getByRole('button').last().click();
  await page.waitForTimeout(2_000);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
}

async function openEditProfile(page: Page) {
  await page.goto('/profile');
  await button(page, 'Edit profile').click();
  await expect(page.getByText('Change profile photo')).toBeVisible();
}

let bLink = '';
let aLink = '';

test.beforeEach(async ({ page }) => {
  needsInbox();
  bLink ||= await profileLinkOf(page, 'member-cards');
  aLink ||= await profileLinkOf(page, 'member');
  await parkedMember(page, 'member');
  await ensureEnglishUK(page);
});

test.describe('Profiles (web)', () => {
  test('PRS-032 PRS-033 PRS-035 PRS-039 PRS-104 My profile, My Activities empty, nothing scheduled, left menu', async ({ page }) => {
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: B_NAME, exact: true }).first()).toBeVisible();
    await expect(page.getByText('Unverified', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Elmhurst Road Neighbours').first(), 'community name').toBeVisible();
    await expect(page.getByText(/^Joined \w+ \d{4}$/).first(), '"Joined [month year]"').toBeVisible();
    await expect(page.getByRole('link', { name: 'Settings' }), 'gear opens Settings').toHaveAttribute('href', '/settings');
    await expect(button(page, 'Share profile').first()).toBeVisible();
    await expect(button(page, 'Edit profile')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get verified' }), 'unverified resident sees Get verified').toBeVisible();

    // PRS-033 / PRS-035: My Activities tabs, empty states
    await expect(page.getByRole('heading', { name: 'My Activities' })).toBeVisible();
    for (const [tab, url, empty] of [
      ['My post', '/profile', 'No posts yet'],
      ['Liked', '/profile/liked', 'No likes yet'],
      ['Comments', '/profile/comments', 'No comments yet'],
      ['Replies', '/profile/replies', 'No replies yet'],
    ]) {
      await page.goto(url);
      await expect(page.getByRole('heading', { name: empty }), `${tab}: "${empty}"`).toBeVisible();
    }

    // PRS-039: nothing scheduled
    await page.goto('/profile/scheduled');
    await expect(page.getByRole('heading', { name: 'No posts yet' })).toBeVisible();
    await expect(page.getByText(/scheduled to go live later will (show|be shown) here/i)).toBeVisible();

    // PRS-104: left menu has Home, Community, Chat and Profile only
    for (const shown of ['Home', 'Community', 'Chat', 'Profile']) {
      await expect(page.getByRole('link', { name: shown, exact: true }).first(), `${shown} in the left menu`).toBeVisible();
    }
    for (const hidden of ['Clubs', 'Services', 'Events']) {
      await expect.soft(page.getByRole('link', { name: hidden, exact: true }), `no ${hidden} in the left menu (W-WEB-01.3)`).toHaveCount(0);
    }
  });

  test("PRS-001 PRS-003 PRS-036 A neighbour's profile: details, actions, no My Activities", async ({ page }) => {
    await page.goto(bLink);
    await expect(page.getByRole('heading', { name: B_NAME, exact: true }).first()).toBeVisible();
    for (const action of ['Share profile', `Mute ${B_FIRST}`, `Block ${B_FIRST}`, `Report ${B_FIRST}`]) {
      await expect(button(page, action), `action "${action}"`).toBeVisible();
    }
    // PRS-003: B is verified with no seat, so no badge; the seeded Chair shows their title
    await expect(page.getByText('Unverified', { exact: true }), 'verified neighbour: no badge').toHaveCount(0);
    // PRS-036: no My Activities and no Scheduled posts on someone else's profile
    await expect(page.getByRole('heading', { name: 'My Activities' })).toHaveCount(0);
    await expect(page.getByText('Scheduled posts')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Get verified' })).toHaveCount(0);
    // PRS-001: design (PRF-SCR-001) shows bio, community name, "Joined [month year]" and a Chat button
    await expect.soft(page.getByText(/Hi neighbours|Hello/).first(), 'bio shows on a neighbour\'s profile (PRO-01.1)').toBeVisible({ timeout: 2_000 });
    await expect.soft(page.getByText('Elmhurst Road Neighbours').nth(1), 'community name on a neighbour\'s profile (PRO-01.1)').toBeVisible({ timeout: 2_000 });
    await expect.soft(page.getByText(/^Joined \w+ \d{4}$/), '"Joined [month year]" on a neighbour\'s profile (PRO-01.1)').toBeVisible({ timeout: 2_000 });
    await expect.soft(page.getByRole('button', { name: 'Chat' }).or(page.getByRole('link', { name: 'Chat', exact: true }).nth(1)), 'Chat button on a neighbour\'s profile (PRO-01.1, PRO-01.5)').toBeVisible({ timeout: 2_000 });

    await page.goto(CHIDI);
    await expect(page.getByText('Chair', { exact: true }), 'seat title under the Chair\'s name').toBeVisible();
  });

  test('PRS-005 Profile photo opens full size and closes back to the profile', async ({ page }) => {
    await page.goto(CHIDI);
    await button(page, /^View .* photo$/).click();
    await expect(page.getByRole('heading', { name: /photo$/ })).toBeVisible();
    await popupButton(page, 'Close').click();
    await expect(page.getByRole('heading', { name: /photo$/ })).toBeHidden();
    await expect(button(page, /^Mute /)).toBeVisible();
  });
});

test.describe('Mute, block and report (web)', () => {
  test.beforeEach(async ({ page }) => {
    await clearBlockAndMute(page, bLink);
  });
  test.afterEach(async ({ page }) => {
    await clearBlockAndMute(page, bLink).catch((e) => console.log(`CLEAN-UP failed: ${e}`));
  });

  test('PRS-009 PRS-010 PRS-011 PRS-014 Mute: pop-up and Cancel, mute, Undo, unmute', async ({ page }) => {
    await page.goto(bLink);
    // PRS-009
    await button(page, `Mute ${B_FIRST}`).click();
    await expect(page.getByRole('heading', { name: `Mute ${B_NAME}` })).toBeVisible();
    await expect(page.getByText(/Are you sure you want to mute/)).toBeVisible();
    await expect.soft(page.getByText(/30 days/), 'mute pop-up mentions 30 days (MUT-01.1)').toBeVisible({ timeout: 2_000 });
    await popupButton(page, 'Cancel').click();
    await expect(page.getByRole('heading', { name: `Mute ${B_NAME}` })).toBeHidden();
    await expect(button(page, `Mute ${B_FIRST}`), 'Cancel changes nothing').toBeVisible();

    // PRS-010 / PRS-011: mute, toast with Undo, Undo
    await button(page, `Mute ${B_FIRST}`).click();
    await expect(page.getByRole('heading', { name: `Mute ${B_NAME}` })).toBeVisible();
    await popupButton(page, 'Yes, mute').click();
    await expect(toast(page, `You muted ${B_NAME}`)).toBeVisible();
    await expect(button(page, `Unmute ${B_FIRST}`)).toBeVisible();
    await button(page, 'Undo').click();
    await expect(button(page, `Mute ${B_FIRST}`), 'Undo removes the mute').toBeVisible();

    // PRS-011: the toast stays about 10 seconds
    await page.reload();
    await button(page, `Mute ${B_FIRST}`).click();
    await expect(page.getByRole('heading', { name: `Mute ${B_NAME}` })).toBeVisible();
    await popupButton(page, 'Yes, mute').click();
    const shownAt = Date.now();
    await expect(toast(page, `You muted ${B_NAME}`)).toBeVisible();
    await expect(toast(page, `You muted ${B_NAME}`)).toBeHidden({ timeout: 20_000 });
    const seconds = (Date.now() - shownAt) / 1000;
    console.log(`PRS-011 mute toast stayed ${seconds.toFixed(1)} s`);
    expect.soft(seconds, 'toast stays about 10 seconds (RUL-01.3)').toBeGreaterThan(7);
    expect.soft(seconds, 'toast stays about 10 seconds (RUL-01.3)').toBeLessThan(14);

    // PRS-014: unmute from the profile
    await page.reload();
    await button(page, `Unmute ${B_FIRST}`).click();
    await expect(page.getByRole('heading', { name: `Unmute ${B_NAME}` })).toBeVisible();
    await expect(popupButton(page, 'Cancel')).toBeVisible();
    await popupButton(page, 'Unmute').click();
    await expect(toast(page, new RegExp(`You (have )?unmuted ${B_NAME}`))).toBeVisible();
    await expect(button(page, `Mute ${B_FIRST}`)).toBeVisible();
  });

  test('PRS-016 PRS-017 PRS-018 PRS-022 Block: pop-up, block, Undo, unblock', async ({ page }) => {
    await page.goto(bLink);
    // PRS-016
    await button(page, `Block ${B_FIRST}`).click();
    await expect(page.getByRole('heading', { name: new RegExp(`^Block ${B_NAME}`) })).toBeVisible();
    await expect(page.getByText(/won.t see their posts or comments/)).toBeVisible();
    await expect.soft(page.getByText(/won.t be notified that you blocked or reported them/i), '"They won\'t be notified…" on the block pop-up (BLK-01.1)').toBeVisible({ timeout: 2_000 });
    const closeOrCancel = popupButton(page, 'Close').or(popupButton(page, 'Cancel'));
    await expect.soft(closeOrCancel, 'the block pop-up has an X (web) to cancel (BLK-01.1)').toBeVisible({ timeout: 2_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: new RegExp(`^Block ${B_NAME}`) })).toBeHidden();
    await expect(button(page, `Block ${B_FIRST}`), 'cancelling changes nothing').toBeVisible();

    // PRS-017 / PRS-018: block, toast with Undo, actions replaced by Unblock, Undo
    await button(page, `Block ${B_FIRST}`).click();
    await popupButton(page, 'Block').click();
    await expect(toast(page, `You blocked ${B_NAME}`)).toBeVisible();
    await expect(button(page, 'Unblock').first()).toBeVisible();
    for (const gone of ['Share profile', `Mute ${B_FIRST}`, `Report ${B_FIRST}`]) {
      await expect(button(page, gone), `"${gone}" is gone after blocking`).toHaveCount(0);
    }
    await button(page, 'Undo').click();
    await expect(button(page, `Block ${B_FIRST}`), 'Undo removes the block').toBeVisible();

    // PRS-022: block again, then unblock from the profile
    await button(page, `Block ${B_FIRST}`).click();
    await popupButton(page, 'Block').click();
    await expect(toast(page, `You blocked ${B_NAME}`)).toBeVisible();
    await page.reload();
    await button(page, 'Unblock').first().click();
    await expect(page.getByRole('heading', { name: `Unblock ${B_NAME}` })).toBeVisible();
    await expect(popupButton(page, 'Cancel')).toBeVisible();
    await popupButton(page, 'Unblock').click();
    await expect(toast(page, new RegExp(`You (have )?unblocked ${B_NAME}`))).toBeVisible();
    await expect(button(page, `Block ${B_FIRST}`), 'actions are back').toBeVisible();
  });

  test('PRS-096 PRS-097 PRS-098 Privacy and Safety: muted and blocked lists, undo from the lists', async ({ page }) => {
    await page.goto(bLink);
    await button(page, `Mute ${B_FIRST}`).click();
    await popupButton(page, 'Yes, mute').click();
    await expect(button(page, `Unmute ${B_FIRST}`)).toBeVisible();
    await button(page, `Block ${B_FIRST}`).click();
    await popupButton(page, 'Block').click();
    await expect(button(page, 'Unblock').first()).toBeVisible();

    // PRS-096
    await openSettings(page, /^Privacy and Safety/);
    await expect(page.getByRole('heading', { name: 'Privacy & Safety' })).toBeVisible();
    await expect(button(page, /^Blocked accounts/)).toBeVisible();
    await expect(button(page, /^Muted accounts/)).toBeVisible();

    // PRS-097: blocked list, unblock from it
    await button(page, /^Blocked accounts/).click();
    await expect(page.getByRole('heading', { name: 'Blocked accounts' })).toBeVisible();
    await expect(page.getByText(/Blocked accounts won.t show up/)).toBeVisible();
    await expect(page.getByText(B_NAME).last(), 'B is in the blocked list').toBeVisible();
    await button(page, 'Unblock').first().click();
    await expect(page.getByRole('heading', { name: `Unblock ${B_NAME}` })).toBeVisible();
    await popupButton(page, 'Unblock').click();
    await expect(toast(page, new RegExp(`You (have )?unblocked ${B_NAME}`))).toBeVisible();
    await expect.soft(page.getByText(/No blocked accounts/i), '"No blocked accounts" when the list is empty').toBeVisible({ timeout: 5_000 });

    // PRS-098: muted list, unmute from it
    await openSettings(page, /^Privacy and Safety/);
    await button(page, /^Muted accounts/).click();
    await expect(page.getByRole('heading', { name: 'Muted accounts' })).toBeVisible();
    await expect(page.getByText(B_NAME).last(), 'B is in the muted list').toBeVisible();
    await button(page, 'Unmute').first().click();
    await popupButton(page, 'Unmute').click().catch(() => undefined); // some lists unmute straight away
    await expect(page.getByRole('heading', { name: 'No muted accounts' })).toBeVisible({ timeout: 10_000 });
  });

  test('PRS-024 PRS-025 Report pop-up: 9 reasons, Submit only with a reason, Others needs words; nothing sent', async ({ page }) => {
    await page.goto(bLink);
    await button(page, `Report ${B_FIRST}`).click();
    await expect(page.getByRole('heading', { name: 'Report' })).toBeVisible();
    await expect(page.getByText(/won.t be notified that you reported/i)).toBeVisible();
    const reasons = ['Misinformation', 'Violent or repulsive', 'Hateful or abusive content', 'Harassment or bullying', 'Sexual or nude activities', 'Suicide or self-harm', 'Scam, spam or fraudulent', 'Impersonation', 'Others'];
    for (const r of reasons) await expect(page.getByText(r, { exact: true }), `reason "${r}"`).toBeVisible();
    await expect(page.locator('input[type=radio]:visible')).toHaveCount(reasons.length);
    await expect(button(page, 'Submit'), 'Submit inactive until a reason is chosen').toBeDisabled();
    await page.getByText('Others', { exact: true }).click();
    const words = page.locator('textarea:visible, input[type=text]:visible').first();
    await expect(words, 'a text box opens under Others').toBeVisible();
    await expect(button(page, 'Submit'), 'Others: Submit inactive until something is typed').toBeDisabled();
    await words.fill('x');
    await expect(button(page, 'Submit')).toBeEnabled();
    // X closes it and nothing is sent
    const sent: string[] = [];
    page.on('request', (r) => { if (/\/report/i.test(r.url()) && r.method() !== 'GET') sent.push(r.url()); });
    await popupButton(page, 'Close').click();
    await expect(page.getByRole('heading', { name: 'Report' })).toBeHidden();
    expect(sent, 'no report sent').toEqual([]);
  });
});

test.describe('Share profile (web)', () => {
  test("PRS-028 PRS-031 Share pop-up: search, members, Copy link (neighbour's and my own)", async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(bLink);
    await button(page, 'Share profile').click();
    await expect(page.getByRole('heading', { name: 'Share profile' })).toBeVisible();
    await expect(page.getByText('Choose up to 5 people.')).toBeVisible();
    await expect(page.locator('input[type=checkbox]').first(), 'members with checkboxes').toBeVisible();
    const search = page.getByRole('searchbox').or(page.getByPlaceholder(/Search/)).first();
    await search.fill('Chidi');
    await expect(page.getByText('Chidi Dawson').last(), 'search finds Chidi').toBeVisible();
    await expect(page.getByText('Abena Boateng'), 'search filters others out').toHaveCount(0);
    await button(page, 'Copy link').click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link, 'https://x').pathname, "Copy link copies the neighbour's profile link").toBe(bLink);
    await popupButton(page, 'Close').click();

    // PRS-031: my own profile, same pop-up with my link
    await page.goto('/profile');
    await button(page, 'Share profile').first().click();
    await expect(page.getByRole('heading', { name: 'Share profile' })).toBeVisible();
    await button(page, 'Copy link').click();
    const own = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(own, 'https://x').pathname, 'Copy link copies my own profile link').toBe(aLink);
  });
});

test.describe('Edit profile (web)', () => {
  test('PRS-048 PRS-054 Edit profile pop-up: photo, name locked, bio, email, home address; X closes', async ({ page }) => {
    await openEditProfile(page);
    for (const label of ['Name', 'Bio', 'Email address']) await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(B_NAME).last()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Name/ }), 'Name cannot be tapped').toHaveCount(0);
    await expect(page.locator('input[name*="name" i]:visible'), 'Name cannot be changed').toHaveCount(0);
    await expect(page.getByText(poolAddress('member'))).toBeVisible();
    await expect(page.locator('input[type=file]'), 'photo can be changed').toHaveCount(1);
    await expect(page.getByRole('button', { name: /remove|delete/i }), 'no way to remove the photo (PHO-01.2)').toHaveCount(0);
    await expect.soft(page.getByText('Coming soon'), 'Home address can be changed from Edit profile (EDT-01.1, MOV-01.x), not "Coming soon"').toHaveCount(0);
    await popupButton(page, 'Close').click();
    await expect(page.getByText('Change profile photo')).toBeHidden();
  });

  test('PRS-051 PRS-052 PRS-053 Change photo: crop with zoom and Done; large and other image types', async ({ page }) => {
    await openEditProfile(page);
    const file = page.locator('input[type=file]').first();
    console.log(`PRS-053 file picker accepts: ${await file.getAttribute('accept')}`);
    await file.setInputFiles(path.join(FIX, 'photo.jpg'));
    await expect(page.getByRole('heading', { name: 'Crop image' })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Zoom' }).or(page.locator('input[type=range]')).first(), 'zoom slider').toBeVisible();
    await button(page, 'Done').click();
    await expect.soft(toast(page, /Picture changed successfully/i), '"Picture changed successfully"').toBeVisible({ timeout: 15_000 });

    // PRS-052: a 16 MB photo is shrunk and saved
    await openEditProfile(page);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: bigPng(16) });
    const crop = page.getByRole('heading', { name: 'Crop image' });
    if (await crop.isVisible({ timeout: 5_000 }).catch(() => false)) await button(page, 'Done').click();
    await expect.soft(page.getByText(/too large/i), 'a 16 MB photo is shrunk, not refused (PHO-01.3)').toHaveCount(0);

    // PRS-053: GIF, WEBP and HEIC are accepted (any image type)
    expect.soft(await file.getAttribute('accept'), 'the picker accepts any image type (PHO-01.3)').toMatch(/image\/\*|gif|webp|heic/);
    await page.keyboard.press('Escape');
  });

  test('PRS-056 PRS-057 PRS-058 Bio: change, limit, empty, then put back', async ({ page }) => {
    const openBio = async () => {
      await openEditProfile(page);
      await button(page, /^Bio/).first().click();
      await expect(page.getByRole('heading', { name: 'Bio' })).toBeVisible();
      return page.locator('textarea[name="about"]:visible');
    };
    try {
      let bio = await openBio();
      await expect(page.getByText(/Describe yourself and let your neighbou?rs connect with you/)).toBeVisible();
      await expect.soft(page.getByText(/^\d+\/160$/), 'bio counter is out of 160 (BIO-01.1)').toBeVisible({ timeout: 2_000 });
      // PRS-057: can't go past 160
      await bio.fill('y'.repeat(200));
      const len = (await bio.inputValue()).length;
      console.log(`PRS-057 bio accepted ${len} characters`);
      expect.soft(len, 'bio stops at 160 characters (BIO-01.1)').toBeLessThanOrEqual(160);
      // PRS-056: change and save
      await bio.fill('Nightly test bio.');
      await popupButton(page, 'Save').click();
      await expect.soft(toast(page, /Bio changed successfully/i)).toBeVisible({ timeout: 10_000 });
      await page.goto('/profile');
      await expect(page.getByText('Nightly test bio.')).toBeVisible();
      // PRS-058: empty bio saves; no bio line
      bio = await openBio();
      await bio.fill('');
      await popupButton(page, 'Save').click();
      await page.waitForTimeout(1_500);
      await page.goto('/profile');
      await expect(page.getByText('Nightly test bio.')).toHaveCount(0);
    } finally {
      const bio = await openBio();
      await bio.fill(DEFAULT_BIO);
      await popupButton(page, 'Save').click();
      await page.waitForTimeout(1_500);
    }
  });

  test('PRS-059 PRS-060 Change email: password check, new email checks (nothing changed)', async ({ page }) => {
    await openEditProfile(page);
    await button(page, /^Email address/).click();
    await expect(page.getByRole('heading', { name: 'Enter password' }).or(page.getByText('Enter password').first())).toBeVisible();
    const pw = page.locator('input[name="password"]');
    await pw.fill('Wrong!Pass1');
    await button(page, 'Continue').click();
    await page.waitForTimeout(2_000);
    const movedOn = await page.locator('input[name="email"]').isVisible().catch(() => false);
    expect.soft(movedOn, 'a wrong password does NOT open "Change email address" (EML-01.1)').toBe(false);
    if (!movedOn) {
      await expect(page.getByText(/Incorrect password|password isn.t right/i)).toBeVisible();
      await pw.fill(PASSWORD);
      await button(page, 'Continue').click();
    }
    // PRS-060
    await expect(page.getByText('Change email address').first()).toBeVisible();
    const email = page.locator('input[name="email"]');
    await email.fill('not-an-email');
    await expect.soft(button(page, 'Continue'), 'Continue inactive for an invalid email').toBeDisabled({ timeout: 2_000 });
    await email.fill(poolAddress('member'));
    await expect.soft(button(page, 'Continue'), 'Continue inactive for your current email').toBeDisabled({ timeout: 2_000 });
    await email.fill(poolAddress('member-cards'));
    await button(page, 'Continue').click();
    await expect(page.getByText(/already (associated with|used by) another account/i)).toBeVisible();
    await page.keyboard.press('Escape');
  });
});

test.describe('Settings (web)', () => {
  test('PRS-077 PRS-078 PRS-079 Settings menu, Terms & Conditions, Your account', async ({ page }) => {
    await openSettings(page);
    for (const item of ['Your account', 'Notification', 'Privacy and Safety', 'Display', 'Language & Region']) {
      await expect(button(page, new RegExp(`^${item}`)).first(), `"${item}" in Settings`).toBeVisible();
    }
    await expect(button(page, /^Language & Region/), 'shows the current language').toContainText('English UK');
    for (const hidden of ['Address book', 'My payment method', 'Security', 'Subscriptions']) {
      await expect.soft(button(page, new RegExp(`^${hidden}`)), `no "${hidden}" in Release 1 Settings (SET-01.1)`).toHaveCount(0);
    }
    // PRS-078
    const terms = page.getByRole('link', { name: /Terms & Conditions/ });
    await expect(terms).toHaveAttribute('href', 'https://www.keyscommunity.co.uk/terms-of-business');
    await expect(terms).toHaveAttribute('target', '_blank');
    // PRS-079
    await button(page, /^Your account/).click();
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible();
    for (const item of ['Change password', 'Deactivate account', 'Log out']) await expect(button(page, item), `"${item}"`).toBeVisible();
  });

  test('PRS-080 PRS-081 Change password: rules, button, wrong current password, mismatch (password unchanged)', async ({ page }) => {
    await openSettings(page, /^Your account/);
    await button(page, 'Change password').click();
    await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible();
    const current = page.locator('input[name="currentPassword"]');
    const next = page.locator('input[name="password"]');
    const again = page.locator('input[name="confirmPassword"]');
    const submit = popupButton(page, 'Change password');
    await expect.soft(page.getByRole('button', { name: /Forgot password/i }).or(page.getByRole('link', { name: /Forgot password/i })).first(), '"Forgot password" on Change password (PWD-01.1)').toBeVisible({ timeout: 2_000 });
    await expect(submit, 'inactive while empty').toBeDisabled();

    // Rules: the button stays inactive until every rule is met (all fields filled)
    for (const rule of [/8 characters/i, /upper.*lower|upper/i, /number/i, /special/i]) {
      await expect(page.getByText(rule).first(), `rule ${rule} is shown`).toBeVisible();
    }
    await current.fill(PASSWORD);
    for (const weak of ['abcdefgh', 'Abcdefgh', 'Abcdefg1', 'abcdef1!', 'Abc1!']) {
      await next.fill(weak);
      await again.fill(weak);
      await expect.soft(submit, `inactive for "${weak}" (a rule not met)`).toBeDisabled({ timeout: 2_000 });
    }
    await current.fill('');
    await next.fill('Keys!Onboard2026' + 'x'.repeat(60));
    expect((await next.inputValue()).length, 'no maximum length').toBeGreaterThan(70);

    // PRS-081 (1): wrong current password. The new password is the CURRENT one, so nothing can change even if it went through.
    await current.fill('Wrong!Pass1');
    await next.fill(PASSWORD);
    await again.fill(PASSWORD);
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByText(/Incorrect password|current password isn.t right/i)).toBeVisible();

    // PRS-081 (2): re-type doesn't match
    await current.fill(PASSWORD);
    await again.fill(PASSWORD + 'x');
    if (await submit.isEnabled()) await submit.click();
    await expect(page.getByText(/passwords? (do not|don.t) match/i)).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('PRS-093 Notification settings show email notifications only', async ({ page }) => {
    await openSettings(page, /^Notification/);
    await page.waitForTimeout(1_500);
    const onSettings = !/\/notifications/.test(page.url());
    expect.soft(onSettings, 'Settings > Notification opens the notification settings, not the notifications page (NOT-01.1)').toBe(true);
    if (onSettings) {
      for (const item of ['All email notification', 'Newsletter', 'Product updates']) await expect(page.getByText(item).first()).toBeVisible();
      for (const gone of ['In-app notification', 'Sign-in alert', 'Account updates']) await expect.soft(page.getByText(gone)).toHaveCount(0);
    }
  });

  test('PRS-099 Display: light, dark and device default, remembered after reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const background = () => page.evaluate(() => {
      const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
      return (c[0] + c[1] + c[2]) / 3;
    });
    const pick = async (value: 'light' | 'dark' | 'device') => {
      await openSettings(page, /^Display/);
      await page.locator(`input[name="theme"][value="${value}"]`).check({ force: true });
      await page.waitForTimeout(800);
    };
    try {
      await openSettings(page, /^Display/);
      await expect(page.locator('input[name="theme"]')).toHaveCount(3);
      await expect(page.locator('input[name="theme"][value="device"]'), 'starts on device default').toBeChecked();
      await pick('light');
      const light = await background();
      await pick('dark');
      const dark = await background();
      expect(dark, 'dark mode makes the page darker').toBeLessThan(light - 60);
      await page.reload();
      expect(await background(), 'dark mode is remembered after reload').toBeLessThan(light - 60);
      await pick('device');
      expect(await background(), 'device default follows the computer (dark here)').toBeLessThan(light - 60);
      await expect(page.locator('input[name="theme"]:checked'), 'only one can be on').toHaveCount(1);
    } finally {
      await pick('device');
    }
  });

  test('PRS-101 PRS-E2E-08 (part) Language & Region: English UK, English US, Deutsch; switches at once', async ({ page }) => {
    const choose = async (value: string) => {
      await openSettings(page);
      await languageButton(page).click();
      await page.locator(`input[name="language"][value="${value}"]`).check({ force: true });
      await button(page, /Change language|Sprache/i).last().click();
      await page.waitForTimeout(2_000);
    };
    try {
      await openSettings(page);
      await languageButton(page).click();
      for (const v of ['en-GB', 'en-US', 'de']) await expect(page.locator(`input[name="language"][value="${v}"]`)).toHaveCount(1);
      await expect(page.locator('input[name="language"][value="en-GB"]'), 'current language ticked').toBeChecked();
      await choose('de');
      await page.goto('/settings');
      const lang = await page.evaluate(() => document.documentElement.lang);
      console.log(`PRS-101 html lang after Deutsch: ${lang}`);
      await expect(page.getByRole('heading', { name: 'Einstellungen' }), 'Settings is in German').toBeVisible();
    } finally {
      await choose('en-GB').catch(() => undefined);
      await ensureEnglishUK(page);
    }
  });

  test('PRS-103 Pop-ups close with Escape and by clicking outside', async ({ page }) => {
    const opens: [string, () => Promise<void>, RegExp | string][] = [
      ['Edit profile', () => openEditProfile(page), 'Change profile photo'],
      ['Mute', async () => { await page.goto(bLink); await button(page, `Mute ${B_FIRST}`).click(); }, `Mute ${B_NAME}`],
      ['Report', async () => { await page.goto(bLink); await button(page, `Report ${B_FIRST}`).click(); }, 'Tell us why you are reporting'],
      ['Settings: Display', () => openSettings(page, /^Display/), 'Use device default settings'],
    ];
    for (const [label, open, marker] of opens) {
      await open();
      const m = page.getByText(marker).first();
      await expect(m, `${label} open`).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(m, `${label}: Escape closes it`).toBeHidden();
      await open();
      await expect(m).toBeVisible();
      await page.mouse.click(5, 300);
      await expect.soft(m, `${label}: clicking outside closes it`).toBeHidden();
    }
    await clearBlockAndMute(page, bLink);
  });

  for (const [label, width, height] of [['desktop', 1280, 800], ['tablet', 744, 1133], ['mobile', 393, 852]] as const) {
    test(`PRS-106 Profile, Edit profile and Settings fit the ${label} width (${width} px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await page.goto('/profile');
      await expect(button(page, 'Edit profile')).toBeVisible();
      expect(await overflow(), 'profile: no sideways scrolling').toBeLessThanOrEqual(1);
      await button(page, 'Edit profile').click();
      await expect(page.getByRole('button', { name: /^(Close|Back)$/ }).last(), 'edit profile fits, with its X or back arrow on screen').toBeInViewport();
      expect(await overflow(), 'edit profile: no sideways scrolling').toBeLessThanOrEqual(1);
      await page.goto('/settings');
      await expect(button(page, /^Your account/)).toBeVisible();
      expect(await overflow(), 'settings: no sideways scrolling').toBeLessThanOrEqual(1);
    });
  }

  // Last: logs the parked resident out (the next test simply logs in again).
  test('PRS-092 Log out: Cancel keeps you in; Log out signs out every tab', async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto('/profile');
    await openSettings(page, /^Your account/);
    await button(page, 'Log out').click();
    await expect(page.getByText(/Are you sure you want to log out of (y?our|our) account/)).toBeVisible();
    await popupButton(page, 'Cancel').click();
    await expect(page.getByText(/Are you sure you want to log out/)).toBeHidden();
    await button(page, 'Log out').click();
    await popupButton(page, 'Log out').click();
    await expect(page.getByPlaceholder('Enter email address')).toBeVisible({ timeout: 20_000 });
    await other.reload();
    await expect(other.getByPlaceholder('Enter email address'), 'the other tab is signed out too').toBeVisible({ timeout: 20_000 });
  });
});

test.describe('Profile & Settings: not automated yet', () => {
  const reasons: [string, string][] = [
    ['PRS-027 PRS-049 PRS-050 PRS-055 PRS-107', 'app only'],
    ['PRS-002 PRS-004', 'need a neighbour with no bio and a development member (seeded data)'],
    ['PRS-006 PRS-012 PRS-013 PRS-019 PRS-020 PRS-021 PRS-023 PRS-E2E-03', 'need Feed posts and Chat between the two residents: added with Home feed and Chat'],
    ['PRS-007 PRS-008 PRS-030', 'need a blocked, a deactivated and another-community resident, and the app'],
    ['PRS-015 PRS-090 PRS-091', 'need backend to move dates (TD-36)'],
    ['PRS-026 PRS-029', 'would send real reports and chat messages every night: to run on demand'],
    ['PRS-034 PRS-037 PRS-038 PRS-040 to PRS-047 PRS-E2E-07', 'need posts and scheduled items: added with Home feed and Updates'],
    ['PRS-061 to PRS-067 PRS-E2E-02 PRS-E2E-05', 'change email end to end and Google/Apple accounts: next, on a weekly fresh account'],
    ['PRS-068 to PRS-076 PRS-E2E-04', 'change home address shows "Coming soon" on web: added when it is built'],
    ['PRS-082 PRS-083 PRS-084 PRS-085 to PRS-089 PRS-E2E-06', 'change password for real, deactivate and come back: next, on a weekly fresh account'],
    ['PRS-094 PRS-095', 'email notification settings are not reachable on web yet (see PRS-093)'],
    ['PRS-100 PRS-102 PRS-105 PRS-108', 'every screen in dark mode, failed saves, app + web together, analytics: manual'],
  ];
  for (const [ids, why] of reasons) test.skip(`${ids}: ${why}`, () => {});
});
