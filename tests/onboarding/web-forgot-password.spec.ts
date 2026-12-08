import { expect, Page, test } from '@playwright/test';
import { AUTH, logIn, loginButton, openSignIn, passwordField, submitEmail } from '../helpers/auth';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { mailText, needsInbox, resetAccountAddress, waitForCode, waitForEmail } from '../helpers/inbox';

/**
 * Onboarding tab, web: forgot password (ONB-060 to ONB-064, E2E-08).
 * Uses one account kept only for this test (QA inbox "+qa-reset" address, password in KEYS_RESET_PASSWORD).
 * Create it once with: npx playwright test --grep @setup
 *
 * The test resets to a temporary password, checks it, then resets back so the account keeps working.
 *
 * Checked on the live dev site (8 Dec): "Forgot your password?" screen and "Send reset code".
 * Not seen yet: the screens after the code is sent. Their names come from the test cases and
 * may need a fix on the first run.
 */

logScreenOnFailure();

const resetPassword =process.env.KEYS_RESET_PASSWORD || '';
const tempPassword = 'Keys!Temp2026x';

async function resetTo(page: Page, email: string, newPassword: string, checkErrors = false) {
  await openSignIn(page);
  await submitEmail(page, email);
  await page.waitForURL(/\/auth\/(login|email\/verify)/);
  test.skip(page.url().includes('/verify'), 'The forgot-password test account does not exist yet: run the one-off setup');
  await page.getByRole('link', { name: 'Forgot password?' }).click();

  // ONB-060: email already filled in
  await expect(page.getByRole('heading', { name: AUTH.resetHeading })).toBeVisible();
  await expect(page.locator('input[name="email"]:visible')).toHaveValue(new RegExp(email.replace(/[+.]/g, '\\$&'), 'i'));
  const since = new Date();
  await page.getByRole('button', { name: 'Send reset code' }).click();
  await expect(page.getByRole('heading', { name: /check your email/i })).toBeVisible();

  const mail = await waitForEmail(email, since);
  const code = mailText(mail).match(/\b(\d{6})\b/)![1];

  const code_ = page.locator('input[name="code"]:visible');
  if (checkErrors) {
    // ONB-061: wrong code is refused on the code screen
    await code_.fill('000001');
    await page.getByRole('button', { name: /continue|verify/i }).click();
    await expect.soft(page.getByText(/Invalid verification code/i), 'wrong reset code is refused on the code screen').toBeVisible();
    if (page.url().includes('/new-password')) {
      // The wrong code was let through: go back and use the real one.
      await page.getByRole('link', { name: 'Back' }).click();
      await expect(code_).toBeVisible();
    }
  }
  await code_.fill(code);
  await page.getByRole('button', { name: /continue|verify/i }).click();

  const newPw = page.getByLabel(/new password|create password|^password/i).first();
  const confirmPw = page.getByLabel(/confirm/i);
  const resetButton = page.getByRole('button', { name: 'Reset password' });
  await expect(newPw).toBeVisible();

  if (checkErrors) {
    // ONB-064: same rules as sign-up
    await newPw.fill('keys2026');
    await confirmPw.fill('keys2026');
    await expect.soft(resetButton, 'Reset password is disabled for a weak password').toBeDisabled({ timeout: 2_000 });
    if (await resetButton.isEnabled()) {
      await resetButton.click();
      await expect(newPw, 'weak password is not accepted').toBeVisible();
    }
    await newPw.fill(newPassword);
    await confirmPw.fill(newPassword + 'x');
    if (await resetButton.isEnabled()) await resetButton.click();
    await expect(page.getByText(AUTH.passwordsDoNotMatch)).toBeVisible();
  }

  await newPw.fill(newPassword);
  await confirmPw.fill(newPassword);
  const changedSince = new Date();
  await resetButton.click();
  await expect(page.getByText(/password reset/i).first()).toBeVisible();
  await page.getByRole('button', { name: /proceed to log in/i }).or(page.getByRole('link', { name: /proceed to log in/i })).click();
  return changedSince;
}

test.describe('Forgot password (web)', () => {
  test.beforeEach(() => {
    needsInbox();
    test.skip(!resetPassword, 'KEYS_RESET_PASSWORD is not set');
  });

  test('E2E-08 ONB-060 to ONB-064 Reset with a code, log in with the new password, old one refused', async ({ page, browser }) => {
    test.setTimeout(6 * 60_000);
    const email = resetAccountAddress();

    // Reset to a temporary password, checking the error paths on the way.
    const changedAt = await resetTo(page, email, tempPassword, true);

    // ONB-063: "Your password was changed" email
    const changedMail = await waitForEmail(email, changedAt);
    expect(mailText(changedMail)).toMatch(/password.*(changed|reset)/i);

    // New password works
    await logIn(page, email, tempPassword);

    // Old password is refused (fresh browser, not signed in)
    const fresh = await browser.newContext();
    const other = await fresh.newPage();
    await openSignIn(other);
    await submitEmail(other, email);
    await passwordField(other).fill(resetPassword);
    await loginButton(other).click();
    await expect(other.getByText(AUTH.incorrectPassword)).toBeVisible();

    // Put the original password back so the account keeps working tomorrow.
    await resetTo(other, email, resetPassword);
    await fresh.close();
  });
});

test.describe('One-off setup', () => {
  test('SETUP Create the forgot-password test account @setup', async ({ page }) => {
    needsInbox();
    test.skip(!resetPassword, 'KEYS_RESET_PASSWORD is not set');
    test.setTimeout(3 * 60_000);
    const email = resetAccountAddress();
    await openSignIn(page);
    const since = new Date();
    await submitEmail(page, email);
    await expect(page, 'account must not exist yet').toHaveURL(new RegExp(`${AUTH.verifyPath}$`));
    await page.locator('input[name="code"]').fill(await waitForCode(email, since));
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading })).toBeVisible();
    await page.getByLabel(/first name/i).fill('Qa');
    await page.getByLabel(/last name/i).fill('Reset');
    await page.getByLabel(/create password|^password/i).first().fill(resetPassword);
    await page.getByLabel(/confirm password/i).fill(resetPassword);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: AUTH.homeAddressHeading })).toBeVisible({ timeout: 20_000 });
  });
});
