import { expect, Page, test } from '@playwright/test';
import fs from 'fs';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedAtAddress, statePath } from '../helpers/pool';
import { chooseHomeType, ONB, pickAddress, signUpToAddress } from '../helpers/onboarding';

/**
 * Onboarding tab, web: community codes (ONB-071 to ONB-080).
 * Codes come from the invite screen: two accounts join Elmhurst Road Neighbours (one in a house,
 * one in a building) and their codes are used by the tests that follow. The codes are kept between
 * runs, so the two members are signed up only when no codes are saved yet (or a saved code stops working).
 * The code checks use a parked account (no code email). Joining with a building code runs on Thursdays.
 * ONB-071 (empty code) is covered by E2E-01. ONB-076 (building code from another street of a
 * development) and ONB-078 (install from an invite link, app only) are not automated here.
 */

logScreenOnFailure();
// Tests run in file order. The codes are kept in a small file, so a failure in one test
// (which restarts the test process) doesn't lose them for the tests after it.

const codeField = (page: Page) => page.locator('input[name="communityCode"]');
const cont = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
// Refusal messages seen: "Community codes are 8 characters" (wrong length), "Invalid community code…" (not found).
const INVALID = /Invalid community code|8 characters|not found|doesn.t exist|isn.t valid/i;
const OTHER_STREET = 'Addington Road Reading'; // a Reading street that is not Elmhurst Road

// Kept between runs (the workflow saves this folder), so the two members are only signed up once.
const CODES_FILE = statePath('community-codes.json');
const saveCodes = (c: { streetCode: string; buildingCode: string }) => fs.writeFileSync(CODES_FILE, JSON.stringify(c));
const loadCodes = () => (fs.existsSync(CODES_FILE) ? JSON.parse(fs.readFileSync(CODES_FILE, 'utf8')) : { streetCode: '', buildingCode: '' });

/** Joins Elmhurst Road Neighbours as House or Building and returns the code on the invite screen. */
async function joinElmhurstAndReadCode(page: Page, tag: string, home: 'House' | 'Building') {
  await signUpToAddress(page, tag, 'Qa', 'Inviter');
  await pickAddress(page, ONB.joinStreet);
  await cont(page).click();
  await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await page.getByRole('button', { name: /^Join/ }).click();
  await chooseHomeType(page, home);
  if (home === 'Building') {
    await expect(page.getByRole('heading', { name: /Pick your building/i })).toBeVisible({ timeout: 15_000 });
    await page.locator('input[name="buildingId"]').first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();
  }
  await page.getByRole('link', { name: 'Enter community' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await page.locator('input[name="safety"]').check({ force: true });
  await cont(page).click();
  await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
  const text = (await page.getByText(/Community code \S+/).textContent()) || '';
  const code = text.replace(/.*Community code\s*/, '').trim();
  console.log(`${home.toUpperCase()} CODE: ${code}`);
  expect(code).toMatch(/^\S{4,}$/);
  return code;
}

test.describe('Community codes (web)', () => {
  test.beforeEach(() => needsInbox());

  test('SETUP-CODES Two members of Elmhurst Road Neighbours (house and building) give their invite codes', async ({ browser }) => {
    const saved = loadCodes();
    test.skip(!!(saved.streetCode && saved.buildingCode), `codes already saved (street ${saved.streetCode}, building ${saved.buildingCode})`);
    test.setTimeout(5 * 60_000);
    const a = await (await browser.newContext()).newPage();
    const streetCode = await joinElmhurstAndReadCode(a, 'codehouse', 'House');
    saveCodes({ streetCode, buildingCode: '' });
    const b = await (await browser.newContext()).newPage();
    const buildingCode = await joinElmhurstAndReadCode(b, 'codebld', 'Building');
    saveCodes({ streetCode, buildingCode });
    expect.soft(buildingCode, 'a building member gets a different code from a street member').not.toBe(streetCode);
  });

  test('ONB-077 ONB-073 ONB-079 ONB-072 ONB-080 Code checks on the address screen, then a code match', async ({ page }) => {
    const { streetCode } = loadCodes();
    test.skip(!streetCode, 'no street code from the setup test');
    test.setTimeout(4 * 60_000);
    await parkedAtAddress(page);

    // ONB-077: a code typed before an address is picked shows no error
    await codeField(page).fill('ZZZZ99');
    await page.waitForTimeout(1_500);
    // A length hint ("Community codes are 8 characters") is fine; the code itself must not be looked up yet.
    await expect.soft(page.getByText(/Invalid community code|not found|doesn.t exist/i), 'code not checked before an address is picked').toHaveCount(0);

    // ONB-073: codes that don't exist (wrong length, and right length) are refused
    await pickAddress(page, ONB.joinStreet);
    for (const bad of ['ZZZZ99', 'ZZZZ9999']) {
      await codeField(page).fill(bad);
      await cont(page).click();
      await expect(page.getByText(INVALID).first(), `"${bad}" is refused`).toBeVisible({ timeout: 10_000 });
      await expect(page).toHaveURL(new RegExp(`${ONB.addressPath}$`));
      console.log(`"${bad}" refused with: ${await page.getByText(INVALID).first().textContent()}`);
    }

    // ONB-079: lower case, or a space after it, is refused
    for (const variant of [streetCode.toLowerCase(), `${streetCode} `]) {
      if (variant === streetCode) continue; // code already all lower case
      await codeField(page).fill(variant);
      await cont(page).click();
      await page.waitForTimeout(1_500);
      await expect.soft(page, `"${variant}" is refused`).toHaveURL(new RegExp(`${ONB.addressPath}$`));
      if (!page.url().endsWith(ONB.addressPath)) await page.goBack();
    }

    // ONB-072: the right code on a matching address shows the community
    await codeField(page).fill(streetCode);
    await cont(page).click();
    if (await page.getByText(INVALID).first().isVisible({ timeout: 3_000 }).catch(() => false)) {
      fs.rmSync(CODES_FILE, { force: true }); // the next run signs up two new members and saves fresh codes
      throw new Error(`The saved street code ${streetCode} is refused now. It has been dropped; the next run gets a new one.`);
    }
    await expect(page).not.toHaveURL(new RegExp(`${ONB.addressPath}$`), { timeout: 15_000 });
    await page.waitForTimeout(1_500);
    console.log(`CODE MATCH SCREEN: ${page.url()} | ${JSON.stringify(await page.getByRole('heading').allTextContents())}`);
    await expect.soft(page.getByRole('heading', { name: /found your community/i }), '"We found your community"').toBeVisible();
    await expect(page.getByText(ONB.joinCommunity, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Join/ })).toBeVisible();
    // Elmhurst Road Neighbours has about 150 residents: no resident or committee counts under 500
    await expect.soft(page.getByText(/\d+\s+(committee|residents?)/i), 'no counts for a community under 500').toHaveCount(0);

    // ONB-080: Not my community opens "What kind of area do you live in?" (nothing is created)
    await page.getByRole('link', { name: 'Not my community' }).click();
    await expect(page.getByRole('heading', { name: /What kind of area do you live in/i })).toBeVisible();
  });

  test('ONB-074 E2E-06 (part) A valid code on an address it does not cover', async ({ page }) => {
    const { streetCode } = loadCodes();
    test.skip(!streetCode, 'no street code from the setup test');
    test.setTimeout(4 * 60_000);
    await parkedAtAddress(page);
    await pickAddress(page, OTHER_STREET);
    await codeField(page).fill(streetCode);
    await cont(page).click();
    await expect(page.getByText(/not eligible/i).first(), '"You\'re not eligible for this community"').toBeVisible({ timeout: 15_000 });

    // Proceed with my address runs normal matching for the person's own street
    await page.getByRole('button', { name: /Proceed with my address/i }).or(page.getByRole('link', { name: /Proceed with my address/i })).first().click();
    const matched = page.getByRole('heading', { name: ONB.pickCommunityHeading });
    const notYet = page.getByText(/isn.t on Keys yet/i);
    await expect(matched.or(notYet).first(), 'normal matching for the person\'s street').toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: /What kind of area do you live in/i }), 'not straight to create').toHaveCount(0);
  });

  test('ONB-075 A building code on the same street: join the building, no home type step @journey-b', async ({ page }) => {
    const { buildingCode } = loadCodes();
    test.skip(!buildingCode, 'no building code from the setup test');
    test.setTimeout(4 * 60_000);
    await signUpToAddress(page, 'codejoinbld', 'Qa', 'Neighbour');
    await pickAddress(page, ONB.joinStreet);
    await codeField(page).fill(buildingCode);
    await cont(page).click();
    await expect(page).not.toHaveURL(new RegExp(`${ONB.addressPath}$`), { timeout: 15_000 });
    await page.waitForTimeout(1_500);
    console.log(`BUILDING CODE SCREEN: ${page.url()} | ${JSON.stringify(await page.getByRole('heading').allTextContents())}`);
    await expect.soft(page.getByText(/qa house/i).first(), 'the building is shown').toBeVisible();
    if (await page.locator('input[type=radio]').count()) await page.locator('input[type=radio]').first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();

    // Straight to the completion screen: "What type of home do you live in?" does not show
    const welcome = page.getByRole('heading', { name: /^Welcome to|is live/i });
    const homeType = page.getByRole('heading', { name: ONB.homeTypeHeading });
    await expect(welcome.or(homeType).first()).toBeVisible({ timeout: 15_000 });
    await expect.soft(homeType, 'no home type step after joining with a building code').toHaveCount(0);
  });
});
