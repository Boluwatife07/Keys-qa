import { expect, Page, test } from '@playwright/test';
import path from 'path';
import { logIn } from '../helpers/auth';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { bigPng } from '../helpers/images';
import { chooseHomeType, ONB, PASSWORD, pickAddress, signUpToAddress, walkTour } from '../helpers/onboarding';

/**
 * Onboarding tab, web: profile setup (photo, bio, safety guidelines: ONB-128, ONB-132 to ONB-136)
 * and stopping part-way then coming back (ONB-161 to ONB-165, ONB-171, ONB-175).
 * Screens learned from the explorer run on 8 Dec.
 */

logScreenOnFailure();

const FIX = path.join(__dirname, '..', 'fixtures');
const TYPE_ERROR = /Choose a JPG or PNG image|isn.t supported|not supported/i;
const TOO_LARGE = /too large/i;

/** Joins Elmhurst Road Neighbours as a house and stops on profile setup. */
async function toProfile(page: Page, tag: string) {
  const email = await signUpToAddress(page, tag, 'Qa', 'Profile');
  await pickAddress(page, ONB.joinStreet);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await page.getByRole('button', { name: /^Join/ }).click();
  await chooseHomeType(page, 'House');
  await page.getByRole('link', { name: 'Enter community' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
  return email;
}

const fileInput = (page: Page) => page.locator('input[type=file]');
/** A picture preview on the profile screen (the chosen photo shown back). */
const preview = (page: Page) => page.locator('main img[src^="blob:"], main img[src^="data:"], img[alt*="profile" i][src]:not([src$=".svg"])').filter({ visible: true });

/** Picks a file, deals with a crop pop-up if one opens, and reports what happened. */
async function pickPhoto(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await fileInput(page).setInputFiles(typeof file === 'string' ? path.join(FIX, file) : file);
  await page.waitForTimeout(1_500);
  const crop = page.getByRole('dialog').filter({ hasText: /crop/i });
  const cropShown = await crop.isVisible().catch(() => false);
  const sliderShown = cropShown && (await crop.getByRole('slider').isVisible().catch(() => false));
  if (cropShown) await crop.getByRole('button', { name: /Done|Save|Apply/ }).first().click();
  await page.waitForTimeout(800);
  const typeError = await page.getByText(TYPE_ERROR).isVisible().catch(() => false);
  const sizeError = await page.getByText(TOO_LARGE).isVisible().catch(() => false);
  const shown = (await preview(page).count()) > 0;
  const name = typeof file === 'string' ? file : file.name;
  console.log(`PHOTO ${name}: crop=${cropShown} slider=${sliderShown} preview=${shown} typeError=${typeError} sizeError=${sizeError}`);
  return { cropShown, sliderShown, typeError, sizeError, shown };
}

test.describe('Profile setup (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-136 ONB-135 ONB-132 ONB-134 ONB-133 ONB-128 Safety tick, bio, photos of every type and a 16 MB photo', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    await toProfile(page, 'photo');
    const cont = page.getByRole('button', { name: 'Continue', exact: true });

    // ONB-136: no Continue without the tick
    await cont.click();
    await expect(page.getByText(/Confirm you.ve read/i).first(), 'asks to confirm the guidelines').toBeVisible();
    await expect(page.getByRole('heading', { name: ONB.profileHeading }), 'cannot continue without the tick').toBeVisible();
    // ...and the guidelines pop-up opens and closes with Got it (which also ticks the box on web)
    await page.getByRole('button', { name: 'Keys safety guidelines' }).click();
    await expect(page.getByRole('heading', { name: 'Stay safe when interacting online' })).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.getByRole('heading', { name: 'Stay safe when interacting online' })).toBeHidden();
    console.log(`SAFETY ticked after Got it: ${await page.locator('input[name="safety"]').isChecked()}`);

    // ONB-135: bio pre-filled, editable, 160 characters with a counter
    const bio = page.locator('textarea[name="about"]');
    await expect.soft(bio, 'bio starts with the suggested text').toHaveValue(/Hi neighbou?rs/i);
    await bio.fill('x'.repeat(170));
    await expect(bio, 'no more than 160 characters').toHaveValue('x'.repeat(160));
    await expect(page.getByText('160/160')).toBeVisible();
    await bio.fill('Hello from the nightly test.');

    // ONB-132: JPG from files opens the crop pop-up with a zoom slider and Done; the photo shows
    const jpg = await pickPhoto(page, 'photo.jpg');
    expect(jpg.typeError, 'JPG is accepted').toBeFalsy();
    expect.soft(jpg.cropShown, 'Crop image pop-up opens').toBeTruthy();
    expect.soft(jpg.sliderShown, 'crop pop-up has a zoom slider').toBeTruthy();
    expect.soft(jpg.shown, 'chosen photo is shown').toBeTruthy();
    const png = await pickPhoto(page, 'photo.png');
    expect(png.typeError, 'PNG is accepted').toBeFalsy();

    // ONB-134: any image type is accepted (decision G-04, 7 Dec)
    for (const f of ['photo.gif', 'photo.webp', 'photo.heic']) {
      const r = await pickPhoto(page, f);
      expect.soft(r.typeError, `${f} is accepted (any image type)`).toBeFalsy();
    }

    // ONB-133: a 16 MB photo is shrunk and accepted
    const big = await pickPhoto(page, { name: 'big-photo.png', mimeType: 'image/png', buffer: bigPng(16) });
    expect.soft(big.sizeError, 'a 16 MB photo is shrunk and accepted').toBeFalsy();

    // Back to a normal photo, tick, Continue (ONB-128 path with a photo)
    await pickPhoto(page, 'photo.jpg');
    if (!(await page.locator('input[name="safety"]').isChecked())) await page.locator('input[name="safety"]').check({ force: true });
    await cont.click();
    await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Stopping part-way and coming back (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-163 ONB-165 ONB-171 ONB-161 ONB-162 ONB-175 Log in again at each step lands where the person stopped', async ({ page, browser }) => {
    test.setTimeout(6 * 60_000);
    const email = await signUpToAddress(page, 'resume', 'Qa', 'Resume');

    /** Logs in fresh (new browser, like after clearing it) and returns the address it lands on. */
    const comeBack = async () => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await logIn(p, email, PASSWORD);
      await p.waitForTimeout(2_000);
      const where = new URL(p.url()).pathname;
      await ctx.close();
      return where;
    };

    // Stopped on the address step
    expect(await comeBack(), 'back on the address step').toBe(ONB.addressPath);

    // ONB-171: refresh keeps the step, clears what wasn't submitted
    await pickAddress(page, ONB.joinStreet);
    await page.reload();
    await expect(page.getByRole('heading', { name: /What.s your home address/ })).toBeVisible();

    // ONB-161: back from community matching returns to the address with it still filled in
    await pickAddress(page, ONB.joinStreet);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('link', { name: 'Back to your address' }).click();
    await expect(page.getByRole('button', { name: 'Clear home address' }), 'picked address is still filled in').toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    await page.locator('input[name="communityId"]').first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();
    await expect(page.getByRole('heading', { name: ONB.homeTypeHeading })).toBeVisible({ timeout: 15_000 });

    // ONB-162 / ONB-175: after joining, browser back does not return to the community or address steps
    await page.goBack();
    await page.waitForTimeout(1_500);
    const afterBack = new URL(page.url()).pathname;
    console.log(`BROWSER BACK AFTER JOINING lands on ${afterBack}`);
    expect.soft([ONB.matchPath, ONB.addressPath], 'no way back to community or address after joining').not.toContain(afterBack);
    await page.goto(ONB.homeTypePath);

    // ONB-163 / ONB-165: stopped on home type, profile and invite
    expect(await comeBack(), 'back on the home type step').toBe(ONB.homeTypePath);
    await chooseHomeType(page, 'House');
    await page.getByRole('link', { name: 'Enter community' }).click();
    await page.getByRole('link', { name: 'Skip for now' }).click();
    await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
    await page.locator('textarea[name="about"]').fill('Typed but not saved');
    await page.reload();
    await expect(page.getByRole('heading', { name: ONB.profileHeading }), 'refresh keeps the step').toBeVisible();
    expect(await comeBack(), 'back on profile setup').toBe(ONB.profilePath);

    await page.locator('input[name="safety"]').check({ force: true });
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
    const afterInvite = await comeBack();
    expect.soft(afterInvite, 'back on the invite step').toBe(ONB.invitePath);

    // Coming back after the invite step: the welcome post prompt and tour still happen once
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await logIn(p, email, PASSWORD);
    await p.waitForTimeout(2_000);
    if (new URL(p.url()).pathname === ONB.invitePath) await p.getByRole('link', { name: /^(Skip|Continue)$/ }).click();
    await expect.soft(p.getByRole('button', { name: 'Post now' }), 'welcome post prompt still shows').toBeVisible({ timeout: 10_000 });
    if (await p.getByRole('button', { name: 'Post now' }).isVisible().catch(() => false)) {
      await p.getByRole('link', { name: 'Skip' }).or(p.getByRole('button', { name: 'Skip' })).first().click();
      const titles = await walkTour(p);
      expect.soft(titles.length, 'tour shows after the welcome prompt').toBeGreaterThan(0);
    }
    await ctx.close();
  });
});
