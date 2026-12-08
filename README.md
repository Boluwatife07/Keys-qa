# KEYS QA: automated web tests

Playwright tests that run against the KEYS dev web app (`https://app.keyscommunity.co.uk`) every night at 02:00 Lagos time, and on demand.

Every test title starts with its ID in the **KEYS Release 1 · Test Cases** workbook (e.g. `ONB-015`), so a result can be matched to its row, requirement and Figma link.

## What's covered

| Feature | File | Covered | Waiting on |
|---|---|---|---|
| Onboarding: language, email screen, log in, log out (web) | `tests/onboarding/web-sign-in.spec.ts` | ONB-003, 004, 013, 014, 015, 016, 018, 019, 053, 054, 055, 057, 058, 172 | Sign-up, account setup and forgot password need a test email code on dev or a test inbox |

Tests that check a decision the app doesn't meet yet are expected to fail until it's fixed. For example, ONB-003 (language screen first, English UK and Deutsch only) fails today because the web app goes straight to the email screen and also lists English US.

## Setup in GitHub (once)

Settings → Secrets and variables → Actions:

- Secret `KEYS_TEST_EMAIL`: an existing dev test account that has finished onboarding
- Secret `KEYS_TEST_PASSWORD`: its password
- Variable `KEYS_BASE_URL` (optional): defaults to `https://app.keyscommunity.co.uk`

Without the secrets, the tests that need an account are skipped, not failed.

## Seeing results

Actions tab → **Nightly KEYS web tests** → a run. The run page shows a table of every test and its result. Download the `playwright-report` file for screenshots, video and a step-by-step trace of each failure.

To run it now: Actions → Nightly KEYS web tests → **Run workflow**.

## Running locally

```bash
npm install
npx playwright install
cp .env.example .env   # fill in the test account
npx playwright test
npx playwright show-report
```
