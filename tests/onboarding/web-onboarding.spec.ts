import { expect, test } from '@playwright/test';
import { AUTH, logIn, logOut } from '../helpers/auth';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import {
  addressBox,
  chooseHomeType,
  finishQuickly,
  ONB,
  PASSWORD,
  houseOnStreet,
  pickAddress,
  signUpToAddress,
  suggestions,
  walkTour,
} from '../helpers/onboarding';

/**
 * Onboarding tab, web: from the home address to Home (address, matching, create, home type,
 * completion, verify screen, profile, invite, welcome post, tour, Release 1 layout).
 * Screens learned from the explorer run on 8 Dec. Each test signs up its own new account.
 *
 * Test data: joins the seeded "Elmhurst Road Neighbours" (Elmhurst Road, Reading).
 * Create tests use a different real street each day (dev only).
 */

logScreenOnFailure();
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

/** A real UK street with (hopefully) no Keys community yet, different each day of the year. */
const CREATE_STREETS = [
  'Acacia Avenue Wembley', 'Beech Grove Harrogate', 'Cedar Road Norwich', 'Holly Lane Exeter', 'Maple Drive Derby',
  'Rowan Close Swindon', 'Elm Grove Southsea', 'Willow Road Bedford', 'Hazel Avenue Leeds', 'Ash Grove Cardiff',
  'Larch Close York', 'Poplar Road Bristol', 'Sycamore Drive Nottingham', 'Birch Avenue Preston', 'Laurel Road Ipswich',
  'Juniper Close Oxford', 'Alder Road Poole', 'Chestnut Grove Leicester', 'Hawthorn Road Bath', 'Linden Avenue Hull',
  'Magnolia Close Cheltenham', 'Hornbeam Road Luton', 'Aspen Drive Chester', 'Walnut Close Coventry', 'Spruce Road Lincoln',
  'Myrtle Road Sheffield', 'Fir Tree Road Guildford', 'Cherry Tree Avenue Worcester', 'Yew Tree Close Stafford', 'Lime Grove Gloucester',
];
const streetForToday = () => {
  const day = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000);
  return CREATE_STREETS[day % CREATE_STREETS.length];
};

test.describe('Home address (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-066 ONB-067 ONB-068 Suggestions while typing; an address must be picked; nonsense finds nothing', async ({ page }) => {
    test.setTimeout(3 * 60_000);
    await signUpToAddress(page, 'addr');
    const cont = page.getByRole('button', { name: 'Continue', exact: true });

    // ONB-066
    await addressBox(page).pressSequentially(ONB.joinStreet, { delay: 30 });
    await expect(suggestions(page).first()).toBeVisible({ timeout: 15_000 });
    await expect(suggestions(page).first()).toContainText('Elmhurst Road');

    // ONB-067: typed but not picked
    const disabledBeforePick = await cont.isDisabled();
    if (!disabledBeforePick) await cont.click();
    await expect(page, 'cannot continue without picking an address').toHaveURL(new RegExp(`${ONB.addressPath}$`));

    // ONB-068
    await addressBox(page).fill('');
    await addressBox(page).pressSequentially('qqqqzzzz xxyyww', { delay: 30 });
    await page.waitForTimeout(2_500);
    await expect.soft(suggestions(page), 'no suggestions for nonsense').toHaveCount(0);
    await expect.soft(page.getByText(/Address not found/i), '"Address not found" message').toBeVisible();
  });

  test('ONB-086 Not my community: Residential street is greyed out on a street that has one', async ({ page }) => {
    test.setTimeout(3 * 60_000);
    await signUpToAddress(page, 'notmine');
    await pickAddress(page, ONB.joinStreet);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('link', { name: 'Not my community' }).click();
    await expect(page).toHaveURL(new RegExp(ONB.createPath));
    await expect(page.getByRole('heading', { name: /What kind of area do you live in/i })).toBeVisible();
    const street = page.getByRole('radio', { name: /residential street/i }).or(page.locator('input[type=radio]').first());
    await expect(street.first(), 'Residential street cannot be picked').toBeDisabled();
  });
});

test.describe('Join an existing street community (web)', () => {
  test.beforeEach(() => needsInbox());

  test('E2E-01 ONB-081 ONB-106 ONB-115 ONB-117 ONB-118 ONB-128 ONB-138 ONB-143 ONB-144 ONB-149 ONB-150 New resident joins Elmhurst Road Neighbours and reaches Home', async ({ page, context }) => {
    test.setTimeout(6 * 60_000);
    const email = await signUpToAddress(page, 'e2e01');

    // Address and matching (ONB-081: one card with type, name, Join, Not my community)
    await pickAddress(page, ONB.joinStreet);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Street community')).toBeVisible();
    await expect(page.getByText(ONB.joinCommunity, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Not my community' })).toBeVisible();
    await page.locator('input[name="communityId"]').first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();

    // ONB-106: House goes straight to completion. ONB-115: "Welcome to" for a joiner.
    await chooseHomeType(page, 'House');
    await expect(page.getByRole('heading', { name: `Welcome to ${ONB.joinCommunity}` })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: 'Enter community' })).toBeVisible();
    await page.getByRole('link', { name: 'Enter community' }).click();

    // ONB-117: You're almost done
    await expect(page.getByRole('heading', { name: ONB.verifyHeading })).toBeVisible();
    await expect(page.getByText(/You.re almost done/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'How does address verification protect me?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verify my address' })).toBeVisible();
    // ONB-118: Skip for now opens profile setup
    await page.getByRole('link', { name: 'Skip for now' }).click();

    // ONB-128: Continue without a photo once the safety guidelines are ticked
    await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
    const cont = page.getByRole('button', { name: 'Continue', exact: true });
    // Without the safety guidelines ticked, the person cannot move on.
    if (await cont.isEnabled()) {
      await cont.click();
      await page.waitForTimeout(1_500);
      await expect.soft(page.getByRole('heading', { name: ONB.profileHeading }), 'cannot continue without ticking the safety guidelines').toBeVisible();
    }
    await page.locator('input[name="safety"]').check({ force: true });
    await cont.click();

    // ONB-138: invite (web): copy link, community code, message
    await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
    await expect(page.getByText(/Community code \S+/)).toBeVisible();
    const code = ((await page.getByText(/Community code \S+/).textContent()) || '').replace(/.*Community code\s*/, '').trim();
    await expect(page.getByText(/Join us at https:\/\/app\.keyscommunity\.co\.uk/)).toBeVisible();
    await page.getByRole('button', { name: /Tap to copy link/ }).click();
    await expect.soft(page.getByText(/Link copied/i), '"Link copied" shows').toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    expect.soft(clip, 'copied message includes the community code').toContain(code);
    // After copying, "Skip" becomes "Continue".
    await page.getByRole('link', { name: /^(Skip|Continue)$/ }).click();

    // ONB-143: welcome post prompt over Home
    await expect(page).toHaveURL(/\/home\/feed/);
    await expect(page.getByRole('heading', { name: `Welcome to ${ONB.joinCommunity}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Post now' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Skip' }).or(page.getByRole('button', { name: 'Skip' })).first()).toBeVisible();

    // ONB-144: post it
    await page.getByRole('button', { name: 'Post now' }).click();
    const composer = page.locator('textarea[name="content"]');
    await expect(composer).toBeVisible();
    await expect.soft(composer, 'suggested text is filled in').not.toHaveValue('');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(composer).toBeHidden({ timeout: 15_000 });

    // ONB-149 / ONB-150: the tour, 5 cards in order, no Clubs, Services or Events
    const titles = await walkTour(page);
    console.log(`TOUR CARDS: ${JSON.stringify(titles)}`);
    expect.soft(titles, 'Release 1 tour cards, in order').toEqual(ONB.tourSteps);

    // The post is in the Feed
    await expect(page.getByText('Qa Nightly').first()).toBeVisible();

    // Log out and back in: straight to Home, no prompt, no tour
    await logOut(page);
    await logIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/home\/feed/);
    await expect(page.getByRole('button', { name: 'Post now' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
  });

  test('ONB-158 Release 1 layout on web: menu Home, Community, Chat, Profile; Home tabs Feed and Updates', async ({ page }) => {
    test.setTimeout(4 * 60_000);
    await signUpToAddress(page, 'layout');
    await pickAddress(page, ONB.joinStreet);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.locator('input[name="communityId"]').first().check({ force: true });
    await page.getByRole('button', { name: /^Join/ }).click();
    await chooseHomeType(page, 'House');
    await finishQuickly(page);
    for (const hidden of ['Clubs', 'Services', 'Events']) {
      await expect.soft(page.getByRole('link', { name: hidden, exact: true }), `${hidden} is not in the menu`).toHaveCount(0);
    }
    for (const shown of ['Home', 'Community', 'Profile']) {
      await expect.soft(page.getByRole('link', { name: shown, exact: true }).first(), `${shown} is in the menu`).toBeVisible();
    }
    await expect.soft(page.getByText('News', { exact: true }), 'no News tab').toHaveCount(0);
    await expect.soft(page.getByText('Updates', { exact: true }).first(), 'Updates tab').toBeVisible();
  });
});

test.describe('Create a street community (web)', () => {
  test.beforeEach(() => needsInbox());

  test('E2E-02 (part) ONB-085 ONB-087 ONB-114 Pioneer creates a street community on a new street', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    await signUpToAddress(page, 'pioneer', 'Qa', 'Pioneer');
    const street = streetForToday();
    const picked = await pickAddress(page, street, houseOnStreet(street));
    console.log(`CREATE STREET: searched "${street}", picked "${picked}"`);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    // ONB-085: nobody on the street yet
    const matched = page.getByRole('heading', { name: ONB.pickCommunityHeading });
    const notYet = page.getByText(/isn.t on Keys yet/i);
    await expect(matched.or(notYet).first()).toBeVisible({ timeout: 15_000 });
    test.skip(await matched.isVisible(), `"${picked}" already has a community (made by an earlier run): pick another street`);
    await page.getByRole('button', { name: 'Create my community' }).or(page.getByRole('link', { name: 'Create my community' })).first().click();

    // ONB-087: Residential street, confirm the street, create
    await expect(page.getByRole('heading', { name: /What kind of area do you live in/i })).toBeVisible();
    await page.getByRole('radio', { name: /residential street/i }).or(page.locator('input[type=radio]').first()).first().check({ force: true });
    await page.getByRole('button', { name: 'Proceed' }).click();
    await expect(page.getByRole('heading', { name: /Confirm your street/i })).toBeVisible();
    const streetName = picked.split(',').map((s) => s.trim()).find((s) => /\b(Road|Avenue|Grove|Lane|Drive|Close|Street)\b/.test(s)) || '';
    if (streetName) await expect(page.getByText(streetName.replace(/^\d+\s+/, '')).first()).toBeVisible();
    await page.getByRole('button', { name: 'Create community' }).click();

    // Home type, then ONB-114: "[Name] is live"
    await chooseHomeType(page, 'House');
    await expect(page.getByRole('heading', { name: /is live/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: 'Enter community' })).toBeVisible();
    await finishQuickly(page);
  });
});
