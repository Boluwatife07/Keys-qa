import { expect, Page, test } from '@playwright/test';
import { AUTH, openSignIn, requestSignUpCode } from '../helpers/auth';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { freshAddress, mailText, needsInbox, waitForCode, waitForEmail } from '../helpers/inbox';

/**
 * Onboarding tab, web: sign-up code and account setup.
 * Each test signs up with a brand-new "+" address of the QA inbox and reads the real code email.
 * To keep code emails down, one sign-up covers most checks every night; resend runs on Mondays
 * and the five-wrong-codes lock on Thursdays.
 */

logScreenOnFailure();

const codeField = (page: Page) => page.locator('input[name="code"]');
const codeContinue = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });

/** Starts sign-up with a fresh address and returns it, with the moment the code was asked for. */
async function startSignUp(page: Page, tag: string) {
  const email = freshAddress(tag);
  await openSignIn(page);
  const since = await requestSignUpCode(page, email);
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

test.describe('Sign-up (web)', () => {
  test.beforeEach(() => needsInbox());

  // One new sign-up (one code email) covers the code email, the code field, a wrong code and account setup.
  test('ONB-017 ONB-031 ONB-030 ONB-021 ONB-020 ONB-032 to ONB-034 ONB-037 ONB-038 ONB-040 Code email, code field, wrong code, then account setup rules', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const { email, since } = await startSignUp(page, 'signup');

    // ONB-017: Verify email screen
    await expect(page.getByRole('heading', { name: AUTH.verifyHeading })).toBeVisible();
    await expect(page.getByText(/Enter the 6-digit verification code sent to/)).toContainText(email);
    await expect(codeField(page)).toBeVisible();
    await expect(codeContinue(page)).toBeVisible();

    // ONB-031: the code email
    const mail = await waitForEmail(email, since);
    const body = mailText(mail);
    // Print the email (code hidden) so its wording can be read in the run log.
    console.log(`\n=== SIGN-UP CODE EMAIL ===\nSubject: ${mail.subject}\n${body.replace(/\b\d{6}\b/g, '[code]').slice(0, 1500)}\n=== END ===\n`);
    expect.soft(body, 'email shows a 6-digit code').toMatch(/\b\d{6}\b/);
    expect.soft(body, 'email says the code expires in 5 minutes').toMatch(/5\s*(minutes|mins)/i);
    expect.soft(body, "email says what to do if you didn't sign up").toMatch(/didn.t|did not|ignore/i);
    const realCode = (body.match(/\b\d{6}\b/) || [''])[0] || (await waitForCode(email, since));

    // ONB-030: only 6 digits
    await codeField(page).pressSequentially('abc');
    await expect.soft(codeField(page), 'letters are not accepted').toHaveValue('');
    await codeField(page).fill('');
    await codeField(page).pressSequentially('1234567');
    await expect.soft(codeField(page), 'a 7th digit is not accepted').toHaveValue('123456');
    await codeField(page).fill('');
    await codeField(page).pressSequentially('12345');
    if (await codeContinue(page).isEnabled()) await codeContinue(page).click();
    await expect(page, '5 digits cannot be submitted').toHaveURL(new RegExp(`${AUTH.verifyPath}$`));

    // ONB-021: a wrong code shows the error and stays on Verify email
    await enterCode(page, realCode === '000001' ? '000002' : '000001');
    await expect(page.getByText(AUTH.invalidCode)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${AUTH.verifyPath}$`));

    // ONB-020 / ONB-032: the correct code opens account setup
    await enterCode(page, realCode);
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

  // Mondays only (two code emails).
  test('ONB-024 ONB-025 Resend after 60 seconds sends a new code and the old one stops working @journey-a', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const { email, since } = await startSignUp(page, 'resend');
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

  // Thursdays only (one code email).
  test('ONB-026 Five wrong codes lock the email and refuse even the correct code @journey-b', async ({ page }) => {
    const { email, since } = await startSignUp(page, 'lock');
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
