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
