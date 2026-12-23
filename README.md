# KEYS QA: automated web tests

Playwright tests that run against the KEYS dev web app (`https://app.keyscommunity.co.uk`) every night at 02:00 Lagos time, and on demand.

Every test title starts with its ID in the **KEYS Release 1 · Test Cases** workbook (e.g. `ONB-015`), so a result can be matched to its row, requirement and Figma link.

## What's covered

| Feature | File | Covered | Waiting on |
|---|---|---|---|
| Onboarding: language, email screen, log in, log out (web) | `tests/onboarding/web-sign-in.spec.ts` | ONB-003, 004, 013, 014, 015, 016, 018, 019, 053, 054, 055, 057, 058, 172 | |
| Onboarding: sign-up code and account setup (web) | `tests/onboarding/web-sign-up.spec.ts` | ONB-017, 020, 021, 024, 025, 026, 030, 031, 032, 033, 034, 037, 038, 040 | |
| Onboarding: forgot password (web) | `tests/onboarding/web-forgot-password.spec.ts` | E2E-08, ONB-060 to 064 | One-off setup run (below) |
| Home feed (web) | `tests/home/web-home.spec.ts` | HOM-001, 007, 008, 009, 021, 044, 045, 047, 048 to 051, 054, 056, 057, 059, 062 to 064, 070, 120, 129, 130, 132 | Polls (need a committee member), streets/buildings audiences, media, scheduling, moderation (see the skipped list in the file) |
| Profile & Settings (web) | `tests/profile-settings/web-profile-settings.spec.ts` | PRS-001, 003, 005, 009 to 011, 014, 016 to 018, 022, 024, 025, 028, 031 to 033, 035, 036, 039, 048, 051 to 054, 056 to 060, 077 to 081, 092, 093, 096 to 099, 101, 103, 104, 106 | Posts and chat (Home feed, Chat), change of address (not built on web), weekly fresh-account journeys (see the skipped list in the file) |
| Address Verification (web) | `tests/address-verification/web-verification.spec.ts` | AV-001, 002, 003, 007, 009, 010, 012, 014 to 017, 019 to 022, 024 (Proceed), 025 (profile), 026 to 030, 043, 045, 048, 081, AV-E2E-01, AV-E2E-02 | Blocked actions, contest, change of address, Deutsch, backend checks (see the skipped list in the file) |

Sign-up tests use a real inbox: each test signs up with a new "+" address of the QA Gmail (`<inbox>+qa-<time>-<test>@gmail.com`) and reads the code from the email. Every address starts with `+qa-`, so test accounts on dev are easy to find and delete.

## Keeping code emails down

Dev stops sending emails after too many in a day, so the suite asks for as few sign-up codes as it can:

- **Parked accounts.** Home feed uses two verified residents, `member-cards` (posts) and `member-c` (likes, comments, replies), plus the unverified `member`. Every test post starts with "QA automated test, deleted straight away" and is deleted in the same test; leftovers are deleted before and after the Home tests.
- **Parked accounts (profile).** Profile & Settings uses two parked residents: `member` mutes, blocks and reports `member-cards` and undoes everything in the same test (and any leftover block or mute is cleared first; the language is put back to English UK before each test). Address verification uses `<inbox>+qa-pool-member@gmail.com`, an unverified resident of Elmhurst Road Neighbours that only ever fails card checks (Stripe test cards), so it stays unverified.
- **Parked accounts (onboarding).** Tests that only look at a step (address, code checks, development name check, profile photo and bio) share accounts parked on that step: `<inbox>+qa-pool-address@gmail.com` and `<inbox>+qa-pool-profile@gmail.com`. They are signed up once and after that log in with the password. If one has moved past its step, the test signs up a new account and says so in the log.
- **Saved invite codes.** The two Elmhurst Road invite codes are kept between runs, so their members are only signed up when no codes are saved, or a saved code stops working.
- **One sign-up for the sign-up checks.** The code email, code field, wrong code and account setup all use one sign-up.
- **Groups by day:**

| Group | When | Tests | Code emails |
|---|---|---|---|
| daily | every night | everything not tagged below | about 2 |
| a (`@journey-a`) | Mondays | E2E-01 (with ONB-158), E2E-02, E2E-03, joining a building, resend code | about 6 |
| b (`@journey-b`) | Thursdays | resume part-way (ONB-161 to 175), joining with a building code, five wrong codes, address verification pass (AV-E2E-02) | about 4 |

So a normal night uses about 2 code emails, Mondays about 8 and Thursdays about 6. The first run after this change signs up the parked accounts and the two code members once (about 4 more).

To count the emails the inbox got on a day: Run workflow, mode **explore**, only `Inbox count`.

Tests that check a decision the app doesn't meet yet are expected to fail until it's fixed.

## Setup in GitHub (once)

Settings → Secrets and variables → Actions:

- Secret `KEYS_TEST_EMAIL`: an existing dev test account that has finished onboarding
- Secret `KEYS_TEST_PASSWORD`: its password
- Variable `KEYS_BASE_URL` (optional): defaults to `https://app.keyscommunity.co.uk`

- Secret `KEYS_INBOX_EMAIL`: the QA Gmail address
- Secret `KEYS_INBOX_APP_PASSWORD`: its Google app password (2-Step Verification must be on)
- Secret `KEYS_RESET_PASSWORD`: any strong password for the forgot-password test account

Without the secrets, the tests that need them are skipped, not failed.

### One-off: create the forgot-password test account

After adding `KEYS_RESET_PASSWORD`: Actions → Nightly KEYS web tests → **Run workflow**, choose mode **setup**, run. It signs up `<inbox>+qa-reset@gmail.com` with that password. Only needed once.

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

## Modes (Run workflow → mode)

- **nightly**: the tests in the chosen groups (see above); the scheduled run picks the groups by day
- **setup**: one-off test accounts (forgot-password account)
- **explore**: signs up a fresh account and walks every onboarding screen, printing each screen in the run log. Used to learn new screens before writing tests.
