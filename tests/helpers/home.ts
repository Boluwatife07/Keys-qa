import { expect, Page } from '@playwright/test';
import { skipTour } from './pool';

/**
 * Home feed on web (screens learned from the explorer runs on 23 Dec 2026).
 * Every post made by the tests starts with MARK, so they are easy to find and are always deleted.
 */
export const MARK = 'QA automated test, deleted straight away';
export const popup = (page: Page) => page.getByRole('dialog').last();

export async function openFeed(page: Page) {
  await page.goto('/home/feed');
  await skipTour(page);
  await expect(page.getByRole('link', { name: 'Feed', exact: true })).toBeVisible();
}

/** The Feed card of a post with this text. */
export const postCard = (page: Page, text: string) => page.locator('article').filter({ hasText: text }).first();

/** Creates a text post from the Feed and returns its link (/home/posts/<id>). */
export async function createPost(page: Page, text: string): Promise<string> {
  await openFeed(page);
  await page.getByRole('button', { name: 'Create post' }).click();
  await popup(page).locator('textarea[name="content"]').fill(text);
  await popup(page).getByRole('button', { name: 'Post', exact: true }).click();
  await expect(postCard(page, text)).toBeVisible({ timeout: 15_000 });
  const href = await postCard(page, text).locator('a[href^="/home/posts/"]').first().getAttribute('href');
  expect(href, 'the new post has a link').toBeTruthy();
  return href!;
}

/** Opens a post (it opens as the "Comments" pop-up over the Feed). */
export async function openPost(page: Page, link: string) {
  await page.goto(link);
  await skipTour(page);
  await expect(popup(page).getByRole('heading', { name: 'Comments' }).first()).toBeVisible({ timeout: 15_000 });
}

/** Deletes every post with MARK that the signed-in resident can delete (clean-up). */
export async function deleteMarkedPosts(page: Page) {
  for (let i = 0; i < 6; i++) {
    await openFeed(page);
    const cards = page.locator('article').filter({ hasText: MARK });
    const n = await cards.count();
    let deleted = false;
    for (let j = 0; j < n; j++) {
      await cards.nth(j).getByRole('button', { name: 'Post options' }).click();
      const del = page.getByRole('menuitem', { name: 'Delete post' });
      if (await del.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await del.click();
        await popup(page).getByRole('button', { name: /^(Delete|Yes, delete|Delete post)$/ }).click();
        await page.waitForTimeout(1_500);
        console.log('CLEAN-UP: deleted a test post');
        deleted = true;
        break;
      }
      await page.keyboard.press('Escape');
    }
    if (!deleted) return;
  }
}

/** If the signed-in resident has liked this post, unlike it (clean-up). */
export async function unlikePost(page: Page, link: string) {
  await page.goto(link);
  await skipTour(page);
  const like = popup(page).getByRole('button', { name: 'Like', exact: true }).first();
  if (!(await like.isVisible({ timeout: 8_000 }).catch(() => false))) return;
  if ((await like.getAttribute('aria-pressed')) === 'true') {
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    console.log(`CLEAN-UP: unliked ${link}`);
  }
}
