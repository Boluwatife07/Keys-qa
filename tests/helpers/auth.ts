import { expect, Page, test } from '@playwright/test';

/** Text and paths seen on the live dev web app (checked 8 Dec 2026). */
export const AUTH = {
  signInPath: '/auth',
  loginPath: '/auth/login',
  resetPath: '/auth/reset',
  languagePath: '/language',
  signInHeading: 'Get closer with your neighbourhood.',
  loginHeading: 'Welcome back',
  languageHeading: 'Choose your preferred language',
  invalidEmail: 'Enter an email address, like name@example.com',
  incorrectPassword: 'Incorrect password',
  verifyPath: '/auth/email/verify',
  verifyHeading: 'Verify email address',
  invalidCode: 'Invalid verification code. Please check and try again.',
  resendCountdown: /Resend code in \d+s/,
  accountSetupHeading: /Let.s get to know you/i,
  homeAddressHeading: /What.s your home address/i,
  resetHeading: 'Forgot your password?',
  passwordsDoNotMatch: /passwords? (do not|don.t) match/i, // web shows "The passwords don’t match"
  termsUrl:'https://www.keyscommunity.co.uk/terms-of-business',
  privacyUrl: 'https://www.keyscommunity.co.uk/privacy-policy',
};

export const testEmail = process.env.KEYS_TEST_EMAIL || '';
export const testPassword = process.env.KEYS_TEST_PASSWORD || '';

/** Skips the current test when the test account isn't configured. */
export function needsTestAccount(withPassword = false) {
  test.skip(!testEmail, 'KEYS_TEST_EMAIL is not set');
  if (withPassword) test.skip(!testPassword, 'KEYS_TEST_PASSWORD is not set');
}

export const emailField = (page: Page) => page.getByPlaceholder('Enter email address');
export const passwordField = (page: Page) => page.getByPlaceholder('Enter password');
export const continueButton = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
export const loginButton = (page: Page) => page.getByRole('button', { name: 'Log in', exact: true });

export async function openSignIn(page: Page) {
  await page.goto(AUTH.signInPath);
  await expect(emailField(page)).toBeVisible();
}

export async function submitEmail(page: Page, email: string) {
  await emailField(page).fill(email);
  await continueButton(page).click();
}

/** Signs in with the test account and waits until the app has left the sign-in pages. */
export async function logIn(page: Page, email = testEmail, password = testPassword) {
  await openSignIn(page);
  await submitEmail(page, email);
  await expect(page).toHaveURL(new RegExp(`${AUTH.loginPath}$`));
  await passwordField(page).fill(password);
  await loginButton(page).click();
  await expect(page).not.toHaveURL(/\/auth/, { timeout: 20_000 });
}

/**
 * Logs out through the app's own Log out control and its confirmation.
 * The exact place of the control is confirmed on the first real run;
 * it matches a link, button or menu item named "Log out".
 */
export async function logOut(page: Page) {
  const logOutControl = page
    .getByRole('button', { name: /log ?out/i })
    .or(page.getByRole('link', { name: /log ?out/i }))
    .or(page.getByRole('menuitem', { name: /log ?out/i }))
    .first();

  if (!(await logOutControl.isVisible())) {
    // Log out is in the "Account options" menu on the Profile page (not in Settings).
    // Go to /profile directly: the left-menu link can be covered by the product tour overlay.
    await page.goto('/profile');
    await page.getByRole('button', { name: 'Account options' }).click({ force: true });
  }
  await logOutControl.click({ force: true });

  const confirm = page.getByRole('dialog').getByRole('button', { name: /log ?out|yes|confirm/i });
  await confirm.click();
  await expect(page.getByRole('heading', { name: AUTH.signInHeading })).toBeVisible({ timeout: 20_000 });
}

/**
 * KEYS limits how many sign-up codes can be asked for in a few minutes ("Too many attempts").
 * Every new sign-up goes through here: sign-ups are spaced at least SIGNUP_GAP apart across the run,
 * and if the limit still shows, it waits and tries again (the test's time limit is extended to match).
 */
const SIGNUP_GAP_MS = Number(process.env.KEYS_SIGNUP_GAP_MS || 45_000);
const LIMIT_WAIT_MS = 150_000;
const STAMP = require('path').join(require('os').tmpdir(), `keys-qa-last-signup-${process.env.GITHUB_RUN_ID || 'local'}`);

async function waitForSignupSlot() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs') as typeof import('fs');
  for (;;) {
    const last = fs.existsSync(STAMP) ? Number(fs.readFileSync(STAMP, 'utf8')) || 0 : 0;
    const wait = last + SIGNUP_GAP_MS - Date.now();
    if (wait <= 0) break;
    await new Promise((r) => setTimeout(r, Math.min(wait, 5_000)));
  }
  fs.writeFileSync(STAMP, String(Date.now()));
}

/** Types a NEW email on the sign-in screen and waits for Verify email. Returns when the code was asked for. */
export async function requestSignUpCode(page: Page, email: string): Promise<Date> {
  // Waiting for a sign-up slot and for the code email both take time: extend this test's limit.
  test.info().setTimeout(test.info().timeout + SIGNUP_GAP_MS + 200_000);
  for (let attempt = 1; attempt <= 4; attempt++) {
    await waitForSignupSlot();
    if (!page.url().endsWith(AUTH.signInPath)) await openSignIn(page);
    const since = new Date();
    await submitEmail(page, email);
    const verify = page.waitForURL(new RegExp(`${AUTH.verifyPath}$`), { timeout: 15_000 }).then(() => 'verify').catch(() => 'stuck');
    const limited = page.getByText(/Too many attempts/i).waitFor({ timeout: 15_000 }).then(() => 'limited').catch(() => 'stuck');
    const outcome = await Promise.race([verify, limited]);
    if (outcome === 'verify' || page.url().endsWith(AUTH.verifyPath)) return since;
    if (outcome === 'limited') {
      console.log(`SIGN-UP LIMIT hit (attempt ${attempt}); waiting ${LIMIT_WAIT_MS / 1000}s`);
      test.info().setTimeout(test.info().timeout + LIMIT_WAIT_MS + 30_000);
      await page.waitForTimeout(LIMIT_WAIT_MS);
      await openSignIn(page);
      continue;
    }
    break;
  }
  await expect(page, 'sign-up should move on to Verify email (if it did not, the screen below shows why)').toHaveURL(
    new RegExp(`${AUTH.verifyPath}$`),
  );
  return new Date();
}
