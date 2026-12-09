import { expect, Page, test } from '@playwright/test';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedAtAddress } from '../helpers/pool';
import { chooseHomeType, finishQuickly, houseOnStreet, ONB, pickAddress, signUpToAddress } from '../helpers/onboarding';

/**
 * Onboarding tab, web: developments and buildings (ONB-091 to ONB-113).
 * Screens learned from the explorer runs on 8 Dec.
 *
 * Test data (dev): the seeded development "Riverside Quarter" (Leeds LS10) is used for the name check;
 * nothing is ever joined to it. Joining buildings uses "Elmhurst Road Neighbours" (Reading).
 * New developments use a different real street each day and a made-up name.
 * The name check uses a parked account (no code email); the tests that create or join run on Mondays.
 */

logScreenOnFailure();

const DEV = {
  namePath: '/onboarding/create/development',
  nameCheckPath: '/onboarding/create/development/name-check',
  streetsPath: '/onboarding/create/development/streets',
  seeded: 'Riverside Quarter',
  alreadyOnKeys: /already on Keys/i,
};

/** Leeds streets near Riverside Quarter, used only for the name check (nothing is created). */
const NAME_CHECK_STREETS = ['Roundhay Road Leeds', 'Harehills Lane Leeds', 'Tong Road Leeds', 'Dewsbury Road Leeds', 'Selby Road Leeds', 'Otley Road Leeds', 'Spen Lane Leeds'];
/** Streets in other cities where a new development is created, one per day. */
const CREATE_DEV_STREETS = [
  'Station Road Kettering', 'Mill Lane Taunton', 'Church Street Darlington', 'Park Road Bolton', 'Victoria Road Swindon',
  'Queens Road Hastings', 'Manor Road Barnsley', 'Kings Road Reading', 'Grange Road Middlesbrough', 'High Street Crewe',
  'New Road Basingstoke', 'Albert Road Colchester', 'Mill Road Cambridge', 'School Lane Stockport', 'London Road Carlisle',
  'Green Lane Wigan', 'West Street Horsham', 'North Road Durham', 'Bridge Street Warrington', 'South Street Dorchester',
  'Chapel Street Penzance', 'Castle Street Shrewsbury', 'Market Street Lancaster', 'George Street Hove', 'Water Lane Ipswich',
  'Springfield Road Chelmsford', 'Highfield Road Blackpool', 'Westfield Road Doncaster', 'Moor Lane Lancaster', 'Bath Road Slough',
];
const today = () => Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000);
/** A made-up two-word name nobody else will have nearby, e.g. "Zarvo Heights". */
function madeUpName(kind: 'dev' | 'building') {
  const c = 'bdfgklmnprstvz', v = 'aeiou';
  const r = (s: string) => s[Math.floor(Math.random() * s.length)];
  const word = () => (r(c) + r(v) + r(c) + r(v) + r(c)).replace(/^./, (x) => x.toUpperCase());
  // Two made-up words: a common word like "Gardens" would match other developments in the name check.
  return `${word()} ${word()}${kind === 'dev' ? '' : ' Qa'}`;
}

/** Gets to "Name your development". `tag` signs up a new account; without it the parked account is used. */
async function toDevelopmentName(page: Page, street: string, tag?: string) {
  if (tag) await signUpToAddress(page, tag, 'Qa', 'Developer');
  else await parkedAtAddress(page);
  const picked = await pickAddress(page, street, houseOnStreet(street));
  console.log(`STREET: searched "${street}", picked "${picked}"`);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const notYet = page.getByRole('link', { name: 'Create my community' });
  const notMine = page.getByRole('link', { name: 'Not my community' });
  await expect(notYet.or(notMine).first()).toBeVisible({ timeout: 15_000 });
  await (await notYet.isVisible() ? notYet : notMine).click();
  await expect(page.getByRole('heading', { name: /What kind of area do you live in/i })).toBeVisible();
  await page.locator('input[name="type"]').nth(1).check({ force: true }); // Development
  await page.getByRole('button', { name: 'Proceed' }).click();
  await expect(page.getByRole('heading', { name: 'Name your development' })).toBeVisible();
  return picked;
}

const nameBox = (page: Page) => page.locator('input[name="name"]:visible');
const proceed = (page: Page) => page.getByRole('button', { name: 'Proceed' });

test.describe('Development name check (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-091 ONB-092 ONB-093 ONB-096 ONB-097 ONB-098 Name rules: empty, exact match blocked, similar names listed (nothing created)', async ({ page }) => {
    test.setTimeout(4 * 60_000);
    await toDevelopmentName(page, NAME_CHECK_STREETS[today() % NAME_CHECK_STREETS.length]); // parked account: nothing is created

    // ONB-091: empty name
    await nameBox(page).fill('');
    await expect.soft(proceed(page), 'Proceed is disabled while the name is empty').toBeDisabled({ timeout: 2_000 });
    if (await proceed(page).isEnabled()) {
      await proceed(page).click();
      await expect(page, 'an empty name does not move on').toHaveURL(new RegExp(`${DEV.namePath}$`));
    }

    // ONB-092: exact name (any capitals) is blocked, with a way to join instead
    for (const exact of [DEV.seeded, DEV.seeded.toLowerCase()]) {
      await nameBox(page).fill(exact);
      await proceed(page).click();
      await expect(page.getByText(DEV.alreadyOnKeys).first(), `"${exact}" is blocked`).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${DEV.namePath}$`));
      await expect(page.getByRole('link', { name: 'join it' })).toBeVisible();
    }

    // ONB-093: similar names show the name-check list
    // Names that are similar to "Riverside Quarter" but never created by any test.
    for (const similar of ['Riverside Quarter Park', 'Riverside-Quarter', 'Riverside Quartr']) {
      if (!page.url().endsWith(DEV.namePath)) await page.getByRole('link', { name: /Back to the development.s name/ }).click();
      await nameBox(page).fill(similar);
      await proceed(page).click();
      await expect(page, `"${similar}" shows the name check`).toHaveURL(new RegExp(DEV.nameCheckPath));
      await expect(page.getByRole('heading', { name: /similar name already exist/i })).toBeVisible();
      await expect(page.getByRole('button', { name: new RegExp(`^Join ${DEV.seeded}`) })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Continue with creation' })).toBeVisible();
      await expect.soft(page.getByText(/\d+(\.\d+)?\s*(km|mi|miles)\b/).first(), 'each match shows its distance').toBeVisible({ timeout: 2_000 });
    }

    // ONB-096: Continue with creation asks "Are you sure?"; Go back returns to the list (nothing created)
    await page.getByRole('button', { name: 'Continue with creation' }).click();
    await expect.soft(page.getByText(/Are you sure/i).first(), '"Are you sure?" shows').toBeVisible();
    const goBack = page.getByRole('button', { name: 'Go back' }).or(page.getByRole('link', { name: 'Go back' })).first();
    if (await goBack.isVisible().catch(() => false)) {
      await expect.soft(page.getByRole('button', { name: 'Create new development' })).toBeVisible();
      await goBack.click();
      await expect(page).toHaveURL(new RegExp(DEV.nameCheckPath));
    } else {
      await page.goto(DEV.nameCheckPath);
    }

    // ONB-097 / ONB-098: the join screen for the existing development (looked at, not confirmed)
    await page.getByRole('button', { name: new RegExp(`^Join ${DEV.seeded}`) }).click();
    await expect(page.getByRole('heading', { name: new RegExp(`Add your street to ${DEV.seeded}`, 'i') }).or(page.getByText(new RegExp(`Add your street to ${DEV.seeded}`, 'i'))).first()).toBeVisible();
    await page.goBack();
    await expect(page, 'back returns to the name-check list').toHaveURL(new RegExp(DEV.nameCheckPath));
  });
});

test.describe('Create a development with a building (web)', () => {
  test.beforeEach(() => needsInbox());

  test('E2E-03 (email) ONB-100 ONB-101 ONB-103 ONB-108 ONB-110 ONB-114 Pioneer creates a development with 5 streets and a building @journey-a', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const street = CREATE_DEV_STREETS[today() % CREATE_DEV_STREETS.length];
    await toDevelopmentName(page, street, 'devnew');
    const devName = madeUpName('dev');
    await nameBox(page).fill(devName);
    await proceed(page).click();
    // A similar name nearby is possible (made-up names are random): go ahead with creation.
    await page.waitForURL(/development\/(streets|name-check)/, { timeout: 15_000 });
    if (page.url().includes('name-check')) {
      console.log('NAME CHECK shown for a made-up name: continuing with creation');
      await page.getByRole('button', { name: 'Continue with creation' }).click();
      const confirm = page.getByRole('button', { name: 'Create new development' }).or(page.getByRole('link', { name: 'Create new development' })).first();
      await expect(confirm).toBeVisible();
      await confirm.click();
    }

    // ONB-100: Shape the development: own street ticked and locked
    await expect(page.getByRole('heading', { name: /Shape (the|your) development/i })).toBeVisible({ timeout: 15_000 });
    const boxes = page.getByRole('checkbox');
    await expect(boxes.nth(1), 'connected streets load').toBeVisible({ timeout: 20_000 });
    await expect(boxes.first(), 'own street is ticked').toBeChecked();
    await expect(boxes.first(), 'own street cannot be unticked').toBeDisabled();

    // ONB-101: maximum 5 streets
    const count = await boxes.count();
    let ticked = 1;
    for (let i = 1; i < count && ticked < 5; i++) {
      if (await boxes.nth(i).isEnabled()) {
        await boxes.nth(i).check({ force: true });
        ticked++;
      }
    }
    console.log(`STREETS: ${count} listed, ${ticked} ticked`);
    if (count > 5) {
      const rest = await boxes.evaluateAll((els) => els.filter((e) => !(e as HTMLInputElement).checked).map((e) => (e as HTMLInputElement).disabled));
      expect.soft(rest.every(Boolean), 'after 5 streets, the rest are locked').toBeTruthy();
    }

    // ONB-103: Add streets creates it; home type opens
    await page.getByRole('button', { name: 'Add streets' }).click();
    // ONB-108: a new development has no buildings: Name your building opens straight away
    await chooseHomeType(page, 'Building');
    await expect(page.getByRole('heading', { name: 'Name your building' })).toBeVisible({ timeout: 15_000 });
    await expect.soft(page.getByText(devName, { exact: true }), 'parent development shows with its name as typed').toBeVisible();

    // ONB-110: Create building disabled while empty; then create
    const create = page.getByRole('button', { name: 'Create building' });
    await expect.soft(create, 'Create building is disabled while the name is empty').toBeDisabled({ timeout: 2_000 });
    if (await create.isEnabled()) {
      await create.click();
      await expect(page.getByRole('heading', { name: 'Name your building' }), 'an empty name creates nothing').toBeVisible();
    }
    const building = madeUpName('building');
    await page.locator('input[name="name"]:visible').fill(building);
    await create.click();

    // ONB-114: "[Name] is live"
    await expect(page.getByRole('heading', { name: /is live/i })).toBeVisible({ timeout: 20_000 });
    await expect.soft(page.getByRole('heading', { name: `${building} is live` }), 'building name kept as typed').toBeVisible();
    await finishQuickly(page);
  });
});

test.describe('Buildings in an existing community (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-107 ONB-109 ONB-111 Pick your building lists buildings; duplicate name refused; join a building @journey-a', async ({ page }) => {
    test.setTimeout(4 * 60_000);
    await signUpToAddress(page, 'bldjoin', 'Qa', 'Resident');
    await pickAddress(page, ONB.joinStreet);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
    await page.locator('input[name="communityId"]').first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();
    await chooseHomeType(page, 'Building');

    // ONB-107: Pick your building lists the community's buildings
    await expect(page.getByRole('heading', { name: /Pick your building/i })).toBeVisible({ timeout: 15_000 });
    const options = page.locator('input[type=radio]');
    await expect(options.first()).toBeVisible();
    const names = (await page.locator('label:visible').allTextContents()).map((t) => t.replace(/^Building/, '').trim()).filter(Boolean);
    console.log(`BUILDINGS: ${JSON.stringify(names.slice(0, 10))}`);
    const existing = names[0];

    // ONB-109: "not listed" opens Name your building. ONB-111: an existing name on this street is refused.
    await page.getByRole('link', { name: /(isn.t|not) listed/i }).first().click();
    await expect(page.getByRole('heading', { name: 'Name your building' })).toBeVisible();
    await page.locator('input[name="name"]:visible').fill(existing.toLowerCase());
    await page.getByRole('button', { name: 'Create building' }).click();
    // Refused: stays on Name your building and points to the existing one ("Pick it from the list").
    await expect(page.getByText(/already exist/i).or(page.getByRole('link', { name: 'Pick it from the list' })).first(), 'duplicate building name is refused').toBeVisible();
    await expect(page.getByRole('heading', { name: 'Name your building' })).toBeVisible();

    // Back to the list and join the first building
    await page.getByRole('link', { name: /Pick it from the list|Back to your street.s buildings/ }).first().click();
    await expect(page.getByRole('heading', { name: /Pick your building/i })).toBeVisible({ timeout: 15_000 });
    await options.first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();
    await expect(page.getByRole('heading', { name: /^Welcome to/ })).toBeVisible({ timeout: 15_000 });
    await finishQuickly(page);
  });
});
