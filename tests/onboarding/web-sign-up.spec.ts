import { expect, Page, test } from '@playwright/test';
import { AUTH, openSignIn, submitEmail } from '../helpers/auth';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { freshAddress, mailText, needsInbox, waitForCode, waitForEmail } from '../helpers/inbox';

/**
 * Onboarding tab, web: sign-up code and account setup.
 * Each test signs up with a brand-new "+" address of the QA inbox and reads the real code email.
 *
 * Checked on the live dev site (8 Dec): Verify email screen, code field, wrong-code error, resend countdown.
 * Not seen yet (no code at the time): the account setup screen. Its field names are taken from
 * the test cases (ONB-032) and may need a fix on the first run.
 */

test.describe.configure({ mode: 'parallel' });
logScreenOnFailure();

const codeField = (page: Page) => page.locator('input[name="code"]');
const codeContinue = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });

/** Starts sign-up with a fresh address and returns it, with the moment the code was asked for. */
async function startSignUp(page: Page, tag: string) {
  const email = freshAddress(tag);
  await openSignIn(page);
  const since = new Date();
  await submitEmail(page, email);
  await expect(page, 'sign-up should move on to Verify email (if it did not, the screen below shows why)').toHaveURL(
    new RegExp(`${AUTH.verifyPath}$`),
    { timeout: 15_000 },
  );
  return { email, since };
}

async function enterCode(page: Page, code: string) {
  await codeField(page).fill(code);
  await codeContinue(page).click();
}

/** "Let's get to know you" fields, found by their labels. */
const setup = (page: Page) => ({
  firstName: page.getByLabel(/first name/i),
  lastName: page.getByLabel(/last name/i),
  password: page.getByLabel(/create password|^password/i).first(),
  confirm: page.getByLabel(/confirm password/i),
  continueButton: page.getByRole('button', { name: 'Continue', exact: true }),
});

test.describe('Sign-up code (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-017 ONB-031 New email opens Verify email and the code email arrives with the right content', async ({ page }) => {
    const { email, since } = await startSignUp(page, 'onb017');
    await expect(page.getByRole('heading', { name: AUTH.verifyHeading })).toBeVisible();
    await expect(page.getByText(/Enter the 6-digit verification code sent to/)).toContainText(email);
    await expect(codeField(page)).toBeVisible();
    await expect(codeContinue(page)).toBeVisible();

    const mail = await waitForEmail(email, since);
    const body = mailText(mail);
    // Print the email (code hidden) so its wording can be read in the run log.
    console.log(`\n=== SIGN-UP CODE EMAIL ===\nSubject: ${mail.subject}\n${body.replace(/\b\d{6}\b/g, '[code]').slice(0, 1500)}\n=== END ===\n`);
    expect.soft(body, 'email shows a 6-digit code').toMatch(/\b\d{6}\b/);
    expect.soft(body, 'email says the code expires in 5 minutes').toMatch(/5\s*(minutes|mins)/i);
    expect.soft(body, "email says what to do if you didn't sign up").toMatch(/didn.t|did not|ignore/i);
  });

  test('ONB-021 Wrong code shows the error and stays on Verify email', async ({ page }) => {
    await startSignUp(page, 'onb021');
    await enterCode(page, '000001');
    await expect(page.getByText(AUTH.invalidCode)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${AUTH.verifyPath}$`));
  });

  test('ONB-030 Code field takes only 6 digits', async ({ page }) => {
    await startSignUp(page, 'onb030');
    await codeField(page).pressSequentially('abc');
    await expect(codeField(page), 'letters are not accepted').toHaveValue('');
    await codeField(page).pressSequentially('1234567');
    await expect(codeField(page), 'a 7th digit is not accepted').toHaveValue('123456');
    await codeField(page).fill('');
    await codeField(page).pressSequentially('12345');
    if (await codeContinue(page).isEnabled()) await codeContinue(page).click();
    await expect(page, '5 digits cannot be submitted').toHaveURL(new RegExp(`${AUTH.verifyPath}$`));
  });

  test('ONB-024 ONB-025 Resend after 60 seconds sends a new code and the old one stops working', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const { email, since } = await startSignUp(page, 'onb024');
    await expect(page.getByText(AUTH.resendCountdown)).toBeVisible();
    const firstCode = await waitForCode(email, since);

    // Resend becomes available after the 60-second countdown.
    const resend = page.getByRole('button', { name: /resend/i }).or(page.getByRole('link', { name: /resend/i }));
    await expect(resend).toBeVisible({ timeout: 75_000 });
    await expect(page.getByText(AUTH.resendCountdown)).toHaveCount(0);
    const resentAt = new Date();
    await resend.first().click();
    const secondCode = await waitForCode(email, resentAt);
    expect(secondCode, 'a different code is sent').not.toBe(firstCode);

    await enterCode(page, firstCode);
    await expect(page.getByText(AUTH.invalidCode), 'the older code is refused').toBeVisible();
    await enterCode(page, secondCode);
    await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading }), 'the newer code is accepted').toBeVisible();
  });

  test('ONB-026 Five wrong codes lock the email and refuse even the correct code', async ({ page }) => {
    const { email, since } = await startSignUp(page, 'onb026');
    const realCode = await waitForCode(email, since);
    for (let i = 1; i <= 5; i++) {
      await enterCode(page, String(100000 + i));
      await page.waitForTimeout(800);
    }
    await expect.soft(page.getByText(/wait|try again in|too many/i).first(), 'a message tells the person to wait').toBeVisible();
    await enterCode(page, realCode);
    await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading }), 'correct code refused during the lock').toHaveCount(0);
  });
});

test.describe('Account setup (web)', () => {
  test.beforeEach(() => needsInbox());

  test('ONB-020 ONB-032 to ONB-034 ONB-037 ONB-038 ONB-040 Correct code, account setup rules, then the account is created', async ({ page }) => {
    test.setTimeout(3 * 60_000);
    const { email, since } = await startSignUp(page, 'setup');
    await enterCode(page, await waitForCode(email, since));

    // ONB-020 / ONB-032
    await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading })).toBeVisible();
    const f = setup(page);
    for (const field of [f.firstName, f.lastName, f.password, f.confirm]) await expect(field).toBeVisible();

    // ONB-037: password rules shown (web lists upper- and lower-case as one rule)
    for (const rule of [/at least 8 characters/i, /upper.*lower/i, /at least one number/i, /special character/i]) {
      await expect(page.getByText(rule).first(), `password rule ${rule} is shown`).toBeVisible();
    }

    // ONB-038: passwords missing a rule keep Continue disabled
    await f.firstName.fill('Qa');
    await f.lastName.fill('Nightly');
    for (const weak of ['Keys!2a', 'keys!2026', 'KEYS!2026', 'Keys!abcd', 'Keys2026a']) {
      await f.password.fill(weak);
      await f.confirm.fill(weak);
      // Test case says Continue stays disabled; at minimum the account must not be created.
      await expect.soft(f.continueButton, `Continue is disabled for "${weak}"`).toBeDisabled({ timeout: 2_000 });
      if (await f.continueButton.isEnabled()) {
        await f.continueButton.click();
        await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading }), `"${weak}" does not create the account`).toBeVisible();
      }
    }

    // ONB-040: mismatched passwords
    await f.password.fill('Keys!2026a');
    await f.confirm.fill('Keys!2026b');
    if (await f.continueButton.isEnabled()) await f.continueButton.click();
    await expect(page.getByText(AUTH.passwordsDoNotMatch)).toBeVisible();

    // ONB-034: empty names
    await f.confirm.fill('Keys!2026a');
    await f.firstName.fill('');
    if (await f.continueButton.isEnabled()) await f.continueButton.click();
    await expect(page.getByText(/^(Add a|Enter your) first name$/)).toBeVisible(); // web shows "Enter your first name"
    await f.firstName.fill('Qa');
    await f.lastName.fill('');
    if (await f.continueButton.isEnabled()) await f.continueButton.click();
    await expect(page.getByText(/^(Add a|Enter your) last name$/)).toBeVisible();

    // ONB-033: valid details create the account
    await f.lastName.fill('Nightly');
    await f.continueButton.click();
    await expect(page.getByRole('heading', { name: AUTH.homeAddressHeading })).toBeVisible({ timeout: 20_000 });
  });
});
