import { Page, test } from '@playwright/test';

/**
 * When a test fails, print what was on screen (address, headings, visible text, buttons,
 * links, fields) into the run log, so failures can be read without downloading screenshots.
 * Never prints field values (no passwords or codes).
 */
export async function describePage(page: Page): Promise<string> {
  if (page.isClosed()) return '(page closed)';
  return page
    .evaluate(() => {
      const visible = (e: Element) => (e as HTMLElement).offsetParent !== null;
      const clean = (s: string | null) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const list = (sel: string, f: (e: Element) => string) =>
        [...document.querySelectorAll(sel)].filter(visible).map(f).filter(Boolean);
      return JSON.stringify(
        {
          url: location.pathname + location.search,
          headings: list('h1,h2,h3', (e) => clean(e.textContent)),
          text: list('p,span,[role=alert],label', (e) => (e.children.length ? '' : clean(e.textContent))).slice(0, 40),
          listItems: list('li,[role=listitem]', (e) => clean(e.textContent)).slice(0, 20),
          menu: list('[role=menu] *,[role=dialog] button,[role=dialog] a', (e) => (e.children.length ? '' : clean(e.textContent))).slice(0, 20),
          buttons: list('button,[role=button],[role=menuitem]', (e) => clean(e.textContent) || `[${clean(e.getAttribute('aria-label'))}]`),
          links: list('a', (e) => `${clean(e.textContent) || clean(e.getAttribute('aria-label'))} -> ${e.getAttribute('href')}`),
          fields: list('input,textarea,select', (e) => {
            const i = e as HTMLInputElement;
            return `${i.name || i.id}:${i.type}${i.placeholder ? ` "${i.placeholder}"` : ''}${i.getAttribute('aria-label') ? ` [${i.getAttribute('aria-label')}]` : ''}`;
          }),
        },
        null,
        1,
      );
    })
    .catch((e) => `(could not read page: ${e})`);
}

/** Call once at the top of a spec file. */
export function logScreenOnFailure() {
  test.afterEach(async ({ page }, info) => {
    if (info.status !== info.expectedStatus) {
      console.log(`\n=== SCREEN AT FAILURE: ${info.title} ===\n${await describePage(page)}\n=== END ===\n`);
    }
  });
}
