import { expect, test } from '@playwright/test';
import {
  AUTH,
  continueButton,
  emailField,
  logIn,
  loginButton,
  logOut,
  needsTestAccount,
  openSignIn,
  passwordField,
  submitEmail,
  testEmail,
} from '../helpers/auth';
import { logScreenOnFailure } from '../helpers/diagnostics';

/**
 * Onboarding tab, web: start, language, email screen, log in, log out.
 * Each title starts with its ID in "KEYS Release 1 · Test Cases" > Onboarding.
 *
 * Not automated yet (they send real emails or need a code):
 *   ONB-017, ONB-026, ONB-031 (sign-up code), ONB-037 to ONB-042 (account setup),
 *   ONB-060 to ONB-065 (forgot password), E2E-01 to E2E-10.
 *   These need a test code on dev or a test inbox from the backend team.
 */

logScreenOnFailure();

test.describe('Start and language (web)', () => {
  test('W-SPL-01.2 Resident/vendor choice is not shown on first visit', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: /I.m a vendor/i }).or(page.getByRole('button', { name: /I.m a vendor/i }))).toHaveCount(0);
    await expect(page.getByText(/I.m a resident/i)).toHaveCount(0);
  });

  test('ONB-003 First visit opens sign-in; the Language link opens the language screen (English UK, English US, Deutsch)', async ({ page }) => {
    // Each Playwright test gets a fresh browser profile, so this is a first visit.
    await page.goto('/');
    await expect(emailField(page), 'sign-in shows first, not the language screen').toBeVisible();
    await expect(page.getByRole('heading', { name: AUTH.languageHeading })).toHaveCount(0);

    await page.getByRole('link', { name: /^Language/ }).click();
    await expect(page.getByRole('heading', { name: AUTH.languageHeading })).toBeVisible();
    await expect(page.locator('input[type="radio"][name="language"]')).toHaveCount(3);
    await expect(page.locator('input[name="language"][value="en-GB"]')).toBeChecked();
    await expect(page.locator('input[name="language"][value="en-US"]')).toHaveCount(1);
    await expect(page.locator('input[name="language"][value="de"]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Proceed' })).toBeVisible();
  });

  test('ONB-004 Choosing Deutsch switches the sign-in screen to German', async ({ page }) => {
    await page.goto(`${AUTH.languagePath}?back=%2Fauth`);
    await page.locator('input[name="language"][value="de"]').check({ force: true });
    await page.getByRole('button', { name: 'Proceed' }).click();
    await expect(page).toHaveURL(/\/auth/);
    await expect(page.getByRole('heading', { name: AUTH.signInHeading })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toHaveCount(0);
  });
});

test.describe('Widths (web)', () => {
  for (const size of [{ name: 'desktop', width: 1280, height: 832 }, { name: 'tablet', width: 744, height: 1133 }, { name: 'mobile', width: 393, height: 852 }]) {
    test(`ONB-170 Sign-in screen fits the ${size.name} width (${size.width} px) with everything reachable`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openSignIn(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, 'no sideways scrolling').toBeLessThanOrEqual(1);
      for (const name of ['Continue', 'Continue with Apple', 'Continue with Google']) {
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport();
      }
    });
  }
});

test.describe('Email screen (web)', () => {
  test('ONB-013 Apple and Google sign-in both show @cross-browser', async ({ page }) => {
    await openSignIn(page);
    await expect(page.getByRole('button', { name: 'Continue with Apple' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  });

  test('ONB-014 Terms of Use and Privacy Policy link to the Keys website in a new tab', async ({ page }) => {
    await openSignIn(page);
    await expect(page.getByText('By continuing you agree to our')).toBeVisible();
    const terms = page.getByRole('link', { name: /Terms of Use/ });
    const privacy = page.getByRole('link', { name: /Privacy Policy/ });
    await expect(terms).toHaveAttribute('href', AUTH.termsUrl);
    await expect(privacy).toHaveAttribute('href', AUTH.privacyUrl);
    await expect(terms).toHaveAttribute('target', '_blank');
    await expect(privacy).toHaveAttribute('target', '_blank');
    // No checkbox: agreeing is by continuing.
    await expect(page.getByRole('checkbox')).toHaveCount(0);
  });

  for (const bad of ['jane', 'jane@', 'jane@mail', '@mail.com', 'jane mail.com']) {
    test(`ONB-015 Invalid email "${bad}" is refused`, async ({ page }) => {
      await openSignIn(page);
      await submitEmail(page, bad);
      await expect(page.getByText(AUTH.invalidEmail)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${AUTH.signInPath}$`));
    });
  }

  test('ONB-016 Empty email cannot continue', async ({ page }) => {
    await openSignIn(page);
    // Either the button is disabled, or clicking it does nothing.
    if (await continueButton(page).isEnabled()) await continueButton(page).click();
    await expect(page).toHaveURL(new RegExp(`${AUTH.signInPath}$`));
    await expect(page.getByRole('heading', { name: AUTH.loginHeading })).toHaveCount(0);
  });

  test('ONB-018 Existing email opens the login screen, not sign-up', async ({ page }) => {
    needsTestAccount();
    await openSignIn(page);
    await submitEmail(page, testEmail);
    await expect(page).toHaveURL(new RegExp(`${AUTH.loginPath}$`));
    await expect(page.getByRole('heading', { name: AUTH.loginHeading })).toBeVisible();
  });

  test('ONB-019 Capitals and spaces around an existing email are ignored', async ({ page }) => {
    needsTestAccount();
    const messy = `  ${testEmail.toUpperCase()}  `;
    await openSignIn(page);
    await submitEmail(page, messy);
    // Lands on login for the existing account, not on Verify email (sign-up).
    await expect(page).toHaveURL(new RegExp(`${AUTH.loginPath}$`));
    await expect(page.getByRole('heading', { name: AUTH.loginHeading })).toBeVisible();
  });
});

test.describe('Log in (web)', () => {
  test('ONB-053 Login screen content', async ({ page }) => {
    needsTestAccount();
    await openSignIn(page);
    await submitEmail(page, testEmail);
    await expect(page.getByRole('heading', { name: AUTH.loginHeading, exact: true })).toBeVisible();
    await expect(page.getByText(/Signing in as/)).toContainText(testEmail, { ignoreCase: true });
    await expect(page.getByRole('link', { name: 'Not you?' })).toHaveAttribute('href', AUTH.signInPath);
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', AUTH.resetPath);
    await expect(loginButton(page)).toBeVisible();

    // Show / hide password: one toggle button ("Show password", pressed or not)
    const toggle = page.getByRole('button', { name: 'Show password' });
    await passwordField(page).fill('Example!123');
    await expect(passwordField(page)).toHaveAttribute('type', 'password');
    await toggle.click();
    await expect(passwordField(page)).toHaveAttribute('type', 'text');
    await toggle.click();
    await expect(passwordField(page)).toHaveAttribute('type', 'password');
  });

  test('ONB-055 Wrong password shows "Incorrect password" and stays on login', async ({ page }) => {
    needsTestAccount();
    await openSignIn(page);
    await submitEmail(page, testEmail);
    await passwordField(page).fill('Wrong-Password-123!');
    await loginButton(page).click();
    await expect(page.getByText(AUTH.incorrectPassword)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${AUTH.loginPath}$`));
  });

  test('ONB-058 Going back from login keeps the typed email', async ({ page }) => {
    needsTestAccount();
    await openSignIn(page);
    await submitEmail(page, testEmail);
    await expect(page).toHaveURL(new RegExp(`${AUTH.loginPath}$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${AUTH.signInPath}$`));
    await expect(emailField(page)).toHaveValue(new RegExp(testEmail, 'i'));
  });

  test('ONB-054 Correct password opens Home with no onboarding screens', async ({ page }) => {
    needsTestAccount(true);
    await logIn(page);
    await expect(page).toHaveURL(/\/home/);
    await expect(page.getByRole('heading', { name: AUTH.languageHeading })).toHaveCount(0);
  });

  test('ONB-057 Stays signed in after the page is reopened', async ({ page, context }) => {
    needsTestAccount(true);
    await logIn(page);
    await page.close();
    const reopened = await context.newPage();
    await reopened.goto('/home');
    await expect(reopened).not.toHaveURL(/\/auth/);
  });

  test('WEB-PROTECT Signed-out visitor opening a protected page is sent to sign-in', async ({ page }) => {
    // Not in the workbook yet; confirmed on the 6 Dec web run.
    await page.goto('/home');
    await expect(page).toHaveURL(new RegExp(`${AUTH.signInPath}$`));
    await expect(page.getByRole('heading', { name: AUTH.signInHeading })).toBeVisible();
  });
});

test.describe('Log out (web)', () => {
  test('ONB-172 Logging out in one tab logs out the other tabs in that browser', async ({ page, context }) => {
    needsTestAccount(true);
    await logIn(page);
    const secondTab = await context.newPage();
    await secondTab.goto('/home');
    await expect(secondTab).not.toHaveURL(/\/auth/);

    await logOut(page);

    await secondTab.reload();
    await expect(secondTab).toHaveURL(new RegExp(`${AUTH.signInPath}$`));
  });
});

test.describe('Not automated on purpose', () => {
  test.skip('ONB-056 Ten wrong passwords do not lock the account', async () => {
    // Would hammer the shared test account; D-11 (lock rule) is still open.
  });
});
