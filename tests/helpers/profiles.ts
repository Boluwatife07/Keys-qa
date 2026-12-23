import { expect, Page } from '@playwright/test';
import fs from 'fs';
import { parkedMember, statePath } from './pool';

/**
 * Profile links of the parked residents, found once by copying each one's own profile link
 * (Share profile > Copy link) and kept between runs.
 */
const IDS_FILE = () => statePath('profile-links.json');

export async function profileLinkOf(page: Page, name: string): Promise<string> {
  const file = IDS_FILE();
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  if (saved[name]) return saved[name];
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await parkedMember(page, name);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Share profile' }).first().click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const path = new URL(link, 'https://app.keyscommunity.co.uk').pathname;
  expect(path, `profile link of ${name}`).toMatch(/^\/profile\/[0-9a-f-]{36}$/);
  saved[name] = path;
  fs.writeFileSync(file, JSON.stringify(saved));
  await page.context().clearCookies();
  return path;
}

/**
 * Clean-up through the screens: if the signed-in resident has blocked or muted the person at `link`,
 * undo it (Unblock, then Unmute), so a failed run never leaves the parked residents blocked or muted.
 */
export async function clearBlockAndMute(page: Page, link: string) {
  await page.goto(link);
  await page.waitForTimeout(1_500);
  const pageUnblock = page.getByRole('button', { name: 'Unblock', exact: true }).first();
  if (await pageUnblock.isVisible().catch(() => false)) {
    await pageUnblock.click();
    await page.getByRole('heading', { name: /^Unblock / }).waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Unblock', exact: true }).last().click();
    await expect(page.getByRole('button', { name: /^Mute / }).or(page.getByRole('button', { name: /^Unmute / }))).toBeVisible({ timeout: 10_000 });
    console.log('CLEAN-UP: unblocked');
  }
  const unmute = page.getByRole('button', { name: /^Unmute / });
  if (await unmute.isVisible().catch(() => false)) {
    await unmute.click();
    await page.getByRole('button', { name: 'Unmute', exact: true }).last().click();
    await expect(page.getByRole('button', { name: /^Mute / })).toBeVisible({ timeout: 10_000 });
    console.log('CLEAN-UP: unmuted');
  }
}
