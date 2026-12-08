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
  passwordsDoNotMatch: 'Passwords do not match',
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
    // Log out sits under Profile / Settings. Go there directly: the left-menu link
    // can be covered by the product tour overlay.
    await page.goto('/profile');
    if (!(await logOutControl.isVisible({ timeout: 5_000 }).catch(() => false))) {
      const settings = page.getByRole('link', { name: /settings/i }).or(page.getByRole('button', { name: /settings/i })).first();
      if (await settings.isVisible().catch(() => false)) await settings.click({ force: true });
    }
  }
  await logOutControl.click({ force: true });

  const confirm = page.getByRole('dialog').getByRole('button', { name: /log ?out|yes|confirm/i });
  await confirm.click();
  await expect(page.getByRole('heading', { name: AUTH.signInHeading })).toBeVisible({ timeout: 20_000 });
}
