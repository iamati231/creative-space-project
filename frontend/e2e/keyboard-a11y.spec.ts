/**
 * Keyboard operation, visible focus indicators and axe-core scans (Issue #30), in a real browser,
 * for the areas the issue touches: mobile navigation, contact form, upload dropzone, social links.
 *
 * Keys are real key presses (Tab, Shift+Tab, Enter, Space, Escape), not synthetic events or
 * element.focus() - focus() is only used to jump to the start of a Tab sequence. A focus indicator
 * counts as visible when an outline, a changed border colour or a box-shadow ring reaches 3:1 against
 * its surroundings (see support/a11y.ts); axe-core covers the remaining WCAG 2.x A/AA rules.
 *
 * Both Playwright projects run every test; tests that only make sense for the mobile menu skip on desktop.
 */
import { test, expect, Locator, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { expectFocusIndicatorOverPhoto, expectReadableText, gotoPinned, stubHeroPhoto, tabTo, tabToOverPhoto } from './support/a11y';

// Reduced motion: AOS elements appear at once (axe would otherwise evaluate half-transparent
// elements) and the header links scroll instantly instead of smoothly.
test.use({ reducedMotion: 'reduce' });

const MAX_FILES = 5; // contact.max.files, seeded by SettingsSeeder
const pdf = (n: number) => ({ name: `anhang-${n}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** A first Tab puts the page in keyboard modality, so later programmatic focus() calls match :focus-visible. */
async function enterKeyboardModality(page: Page) {
  await page.keyboard.press('Tab');
}

/** axe-core violations inside `selectors`, as readable one-liners. */
async function axeViolations(page: Page, selectors: string[]): Promise<string[]> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  for (const selector of selectors) builder = builder.include(selector);
  const { violations } = await builder.analyze();
  return violations.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
}

async function fillToLimit(page: Page) {
  await page.locator('#contact-upload').setInputFiles(Array.from({ length: MAX_FILES }, (_, i) => pdf(i)));
  await expect(page.locator('.file-item')).toHaveCount(MAX_FILES);
}

test.describe('visible keyboard focus indicators', () => {
  // All three header variants: the controls are the same, the order is the one of the page, and the navigation is inline (classic, floating) or
  // the menu (minimal, and every variant up to 992px).
  for (const variant of ['classic', 'floating', 'minimal'] as const) {
    test(`${variant} header: Tab reaches every control and each shows a visible indicator`, async ({ page, isMobile }) => {
      await gotoPinned(page, '/', { headerVariant: variant });
      // Scrolled, the header is the solid sticky bar. Over the hero photo the indicator's contrast cannot
      // be derived from DOM colours (it is a background image), so that state is not asserted here.
      await page.evaluate(() => window.scrollTo(0, 600));
      const header = page.locator('header');
      await expect(header).toHaveClass(/sticky/);

      await tabTo(page, header.locator('.logo'), 'logo');
      if (!isMobile && variant !== 'minimal') {
        const links = header.locator('nav a');
        for (let i = 0; i < (await links.count()); i++) await tabTo(page, links.nth(i), `nav link ${i + 1}`);
      }
      await tabTo(page, header.locator('.lang-toggle'), 'language toggle');
      await tabTo(page, header.locator('.dark-mode-toggle'), 'dark-mode toggle');
      if (isMobile || variant === 'minimal') await tabTo(page, header.locator('.mobile-menu-btn'), 'menu button');
    });
  }

  test('contact social links', async ({ page }) => {
    await gotoPinned(page);
    await enterKeyboardModality(page);
    const social = page.locator('.contact-info .social-link');
    expect(await social.count()).toBeGreaterThan(1);
    await social.nth(1).focus();
    await tabTo(page, social.first(), 'first contact social link', 'Shift+Tab');
    for (let i = 1; i < (await social.count()); i++) await tabTo(page, social.nth(i), `contact social link ${i + 1}`);
  });

  test('contact form: fields, dropzone and submit button, then the footer social links', async ({ page }) => {
    await gotoPinned(page);
    await enterKeyboardModality(page);
    const form = page.locator('.contact-form');
    await page.locator('.contact-info .social-link').last().focus();
    await tabTo(page, form.locator('#contact-name'), 'name field');
    await tabTo(page, form.locator('#contact-email'), 'email field');
    await tabTo(page, form.locator('#contact-subject'), 'subject field');
    await tabTo(page, form.locator('#contact-message'), 'message field');
    await tabTo(page, form.locator('.dropzone'), 'upload dropzone');
    await tabTo(page, form.locator('button[type="submit"]'), 'submit button');
    const footerSocial = page.locator('footer .social-link');
    expect(await footerSocial.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await footerSocial.count()); i++) await tabTo(page, footerSocial.nth(i), `footer social link ${i + 1}`);
  });

  test('invalid fields keep a visible indicator while focused', async ({ page }) => {
    await gotoPinned(page);
    await enterKeyboardModality(page);
    const form = page.locator('.contact-form');
    const name = form.locator('#contact-name');
    await name.focus();
    await page.keyboard.press('Enter'); // implicit submit of the empty form -> validation errors
    await expect(name).toHaveAttribute('aria-invalid', 'true');

    await tabTo(page, form.locator('#contact-email'), 'invalid email field');
    await tabTo(page, name, 'invalid name field', 'Shift+Tab');
    await tabTo(page, form.locator('#contact-email'), 'invalid email field (again)');
    await tabTo(page, form.locator('#contact-subject'), 'subject field');
    await tabTo(page, form.locator('#contact-message'), 'invalid message field');
  });
});

// The header is transparent above the fold and sits on the hero photo, which the DOM cannot describe. The hero
// paints rgba(0,0,0,.6) over it, so any photo lies between a black and a white one: the darkest and the brightest
// backdrop the controls can ever have. An indicator that reaches 3:1 on both is visible on every photo.
test.describe('focus indicators over the hero photo (transparent header)', () => {
  for (const variant of ['floating', 'minimal'] as const) {
    for (const shade of ['white', 'black'] as const) {
      test(`${variant} header over a ${shade} photo: every control shows a visible indicator on all four sides`, async ({ page }) => {
        await stubHeroPhoto(page, shade);
        await gotoPinned(page, '/', { headerVariant: variant });
        const header = page.locator('header');
        await expect(header, 'the header has to be the transparent one for this test').not.toHaveClass(/sticky|solid/);
        await enterKeyboardModality(page);

        const controls: [string, Locator][] = [['logo', header.locator('.logo')]];
        const links = header.locator('nav a');
        for (let i = 0; i < (await links.count()); i++) controls.push([`nav link ${i + 1}`, links.nth(i)]);
        controls.push(
          ['language toggle', header.locator('.lang-toggle')],
          ['dark-mode toggle', header.locator('.dark-mode-toggle')],
          ['menu button', header.locator('.mobile-menu-btn')],
        );

        let checked = 0;
        for (const [name, control] of controls) {
          if (!(await control.isVisible())) continue; // e.g. no hamburger in the desktop Floating header
          await expectFocusIndicatorOverPhoto(page, control, `${variant} header, ${shade} photo, ${name}`);
          checked += 1;
        }
        expect(checked, 'logo, language toggle and dark-mode toggle are always checked').toBeGreaterThanOrEqual(3);
      });
    }
  }
});

test.describe('keyboard operation', () => {
  test('mobile navigation: Enter/Space open it, Tab stays inside, Escape and Enter on a link close it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the hamburger menu only exists up to 992px');
    await stubHeroPhoto(page, 'white'); // the brightest photo the transparent header can sit on
    await gotoPinned(page);
    const header = page.locator('header');
    const button = header.locator('.mobile-menu-btn');
    const nav = page.locator('#mobile-nav');
    const links = nav.locator('a');

    // Reach the menu button with real Tab presses: logo -> language toggle -> dark-mode toggle -> menu button.
    // The page is not scrolled, so these four sit on the transparent header over the photo.
    await tabToOverPhoto(page, header.locator('.logo'), 'logo');
    await tabToOverPhoto(page, header.locator('.lang-toggle'), 'language toggle');
    await tabToOverPhoto(page, header.locator('.dark-mode-toggle'), 'dark-mode toggle');
    await tabToOverPhoto(page, button, 'menu button');
    await expect(button).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(nav).toHaveClass(/active/);
    const count = await links.count();
    expect(count).toBeGreaterThan(1);
    await expect(links.first(), 'opening moves focus to the first link').toBeFocused();

    for (let i = 1; i < count; i++) await tabTo(page, links.nth(i), `menu link ${i + 1}`);
    await page.keyboard.press('Tab');
    await expect(links.first(), 'Tab past the last link wraps to the first (focus trap)').toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(links.last(), 'Shift+Tab before the first link wraps to the last').toBeFocused();

    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button, 'Escape returns focus to the menu button').toBeFocused();

    await page.keyboard.press('Space');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(links.first()).toBeFocused();

    // Enter on a link follows it, closes the menu and returns focus to the button.
    await links.last().focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    await expect.poll(() => page.evaluate(() => Math.round(document.querySelector('#contact')!.getBoundingClientRect().top)))
      .toBeLessThan(150);
  });

  test('contact form: filled and submitted with Tab, Space and Enter only', async ({ page }) => {
    await gotoPinned(page);
    let submissions = 0;
    await page.route('**/api/contact', async (route) => {
      submissions += 1;
      await route.fulfill({ status: 200, json: { success: true } });
    });
    const form = page.locator('.contact-form');
    const [name, email, subject, message, dropzone, submit] = [
      form.locator('#contact-name'), form.locator('#contact-email'), form.locator('#contact-subject'),
      form.locator('#contact-message'), form.locator('.dropzone'), form.locator('button[type="submit"]'),
    ];

    await enterKeyboardModality(page);
    await page.locator('.contact-info .social-link').last().focus();
    for (const [field, text] of [[name, 'Erika Muster'], [email, 'erika@example.com'], [subject, 'Anfrage'], [message, 'Hallo zusammen']] as const) {
      await page.keyboard.press('Tab');
      await expect(field).toBeFocused();
      await page.keyboard.type(text);
    }
    await page.keyboard.press('Tab');
    await expect(dropzone).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(submit).toBeFocused();

    await page.keyboard.press('Space');
    await expect(form.locator('.alert-success')).toBeVisible();
    await expect.poll(() => submissions).toBe(1);
    await expect(name, 'the form is reset after a successful submit').toHaveValue('');

    // Enter inside a field submits as well.
    await name.focus();
    await page.keyboard.type('Erika Muster');
    await page.keyboard.press('Tab');
    await page.keyboard.type('erika@example.com');
    await message.focus();
    await page.keyboard.type('Zweite Nachricht');
    await email.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => submissions).toBe(2);
  });

  test('contact form: validation errors are tied to their fields (aria-invalid + aria-describedby)', async ({ page }) => {
    await gotoPinned(page);
    await enterKeyboardModality(page);
    const form = page.locator('.contact-form');
    await form.locator('#contact-name').focus();
    await page.keyboard.press('Enter');

    for (const id of ['contact-name', 'contact-email', 'contact-message']) {
      const field = form.locator(`#${id}`);
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAttribute('aria-describedby', `${id}-error`);
      await expect(form.locator(`#${id}-error`), `${id} error message`).toBeVisible();
      await expect(form.locator(`#${id}-error`)).not.toHaveText('');
    }
    await expect(form.locator('#contact-subject'), 'the optional subject is never invalid').not.toHaveAttribute('aria-invalid', 'true');
  });

  test('upload dropzone: Enter and Space open the file chooser', async ({ page }) => {
    await gotoPinned(page);
    await enterKeyboardModality(page);
    const dropzone = page.locator('.dropzone');
    await expect(dropzone).toHaveAttribute('role', 'button');
    await expect(dropzone).toHaveAttribute('tabindex', '0');
    await expect(dropzone).not.toHaveAttribute('aria-disabled', 'true');

    await page.locator('#contact-message').focus();
    await page.keyboard.press('Tab');
    await expect(dropzone).toBeFocused();

    for (const key of ['Enter', 'Space']) {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press(key)]);
      expect(chooser.isMultiple(), `${key} opens the multi-file chooser`).toBe(true);
    }

    // A file picked through the keyboard-opened chooser is listed.
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    await chooser.setFiles(pdf(1));
    await expect(page.locator('.file-item')).toHaveCount(1);
  });

  test('upload dropzone: disabled semantics once the file limit is reached', async ({ page }) => {
    await gotoPinned(page);
    await enterKeyboardModality(page);
    const form = page.locator('.contact-form');
    const dropzone = form.locator('.dropzone');
    await fillToLimit(page);

    // Exposed to assistive technology as a disabled button, not just styled that way.
    await expect(dropzone).toHaveAttribute('aria-disabled', 'true');
    await expect(dropzone).toBeDisabled();
    await expect(dropzone).toHaveAttribute('role', 'button');
    await expect(dropzone).toHaveAttribute('tabindex', '-1');
    await expect(form.locator('#contact-upload')).toBeDisabled();
    // The reason is part of what a screen reader announces, not only visible text.
    const description = await dropzone.getAttribute('aria-describedby');
    expect(description, 'the disabled reason must be referenced by the dropzone').toBeTruthy();
    await expect(page.locator(`#${description!.split(' ')[0]}`)).toContainText(String(MAX_FILES));

    // Not in the Tab order: Tab from the message field goes straight to the first remove-file button...
    await form.locator('#contact-message').focus();
    await page.keyboard.press('Tab');
    await expect(form.locator('.file-remove').first()).toBeFocused();
    // ...and Shift+Tab from the submit button comes back to the last one.
    await form.locator('button[type="submit"]').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(form.locator('.file-remove').last()).toBeFocused();

    // Neither keys nor a click open the chooser while it is disabled.
    let opened = 0;
    page.on('filechooser', () => { opened += 1; });
    await dropzone.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await dropzone.click({ force: true });
    await page.waitForTimeout(500); // a chooser would open within a few ms; there is nothing to wait for
    expect(opened, 'file choosers opened by a disabled dropzone').toBe(0);

    // Removing a file with the keyboard re-enables it.
    await form.locator('.file-remove').first().focus();
    await page.keyboard.press('Enter');
    await expect(form.locator('.file-item')).toHaveCount(MAX_FILES - 1);
    await expect(dropzone).not.toHaveAttribute('aria-disabled', 'true');
    await expect(dropzone).toHaveAttribute('tabindex', '0');
    await expect(form.locator('#contact-upload')).toBeEnabled();
  });

  test('upload dropzone: a file dropped on the enabled dropzone is added', async ({ page }) => {
    await gotoPinned(page);
    await page.locator('.contact-form .dropzone').drop({ files: pdf(1) });
    await expect(page.locator('.file-item')).toHaveCount(1);
    await expect(page.locator('.file-name')).toHaveText('anhang-1.pdf');
  });

  test('upload dropzone: a file dragged onto the disabled dropzone is swallowed - no navigation, no upload, no extra file', async ({ page }) => {
    await gotoPinned(page);
    const form = page.locator('.contact-form');
    const dropzone = form.locator('.dropzone');
    await fillToLimit(page);
    await expect(dropzone).toHaveAttribute('aria-disabled', 'true');
    await form.locator('#contact-name').fill('Erika Muster'); // what a navigation to the dropped file would destroy

    // Every drag event, and whether the page cancelled it, read once the event has been fully dispatched. A
    // cancelled drag is never handed to the browser's default: opening the dropped file in this tab.
    await page.evaluate(() => {
      const seen: { type: string; cancelled: boolean | null }[] = [];
      (window as any).__dragEvents = seen;
      for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
        document.addEventListener(type, (event) => {
          const record = { type, cancelled: null as boolean | null };
          seen.push(record);
          setTimeout(() => { record.cancelled = event.defaultPrevented; }, 0);
        }, true);
      }
    });
    const urlBefore = page.url();
    const requests: string[] = [];
    let navigations = 0;
    let choosers = 0;
    page.on('request', (request) => {
      if (request.method() !== 'GET' || request.url().includes('/api/contact')) requests.push(`${request.method()} ${request.url()}`);
    });
    page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations += 1; });
    page.on('filechooser', () => { choosers += 1; });

    // Playwright fails this call when the dragover handler does not call preventDefault(), i.e. the drop is refused.
    await dropzone.drop({ files: { name: 'zu-viel.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') } });
    await page.waitForTimeout(500); // an upload or a navigation would start within a few ms; there is nothing to wait for

    const events = await page.evaluate(() => (window as any).__dragEvents as { type: string; cancelled: boolean | null }[]);
    expect(events.map((e) => e.type)).toEqual(['dragenter', 'dragover', 'drop']);
    expect(events.filter((e) => !e.cancelled).map((e) => e.type), 'drag events the page did not cancel').toEqual([]);

    expect(page.url()).toBe(urlBefore);
    expect(navigations, 'main-frame navigations').toBe(0);
    expect(requests, 'uploads or other writes').toEqual([]);
    expect(choosers, 'file choosers').toBe(0);
    await expect(form.locator('#contact-name'), 'the form is untouched').toHaveValue('Erika Muster');
    await expect(form.locator('.file-item')).toHaveCount(MAX_FILES);
    await expect(form.locator('.file-name').filter({ hasText: 'zu-viel.pdf' })).toHaveCount(0);
    await expect(form.locator('.alert-error'), 'the visitor is told why').toContainText(`Maximal ${MAX_FILES}`);
  });
});

test.describe('axe-core (WCAG 2.x A/AA)', () => {
  test('header, scrolled and (on mobile) with the menu open', async ({ page, isMobile }) => {
    await gotoPinned(page);
    // Over the hero photo axe cannot determine the background, so scan the solid sticky bar.
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(page.locator('header')).toHaveClass(/sticky/);
    expect(await axeViolations(page, ['header'])).toEqual([]);
    if (isMobile) {
      await page.locator('.mobile-menu-btn').click();
      await expect(page.locator('#mobile-nav')).toHaveClass(/active/);
      expect(await axeViolations(page, ['header'])).toEqual([]);
    }
  });

  // Regression: the white text of the transparent header also applied to the opened menu, a solid card, so
  // its links were white on white (light mode, page not scrolled, Floating/Minimal header).
  for (const variant of ['classic', 'floating', 'minimal'] as const) {
    test(`${variant} header: the opened menu above the fold has readable links and a visible indicator`, async ({ page, isMobile }) => {
      test.skip(!isMobile && variant !== 'minimal', 'the Classic and the Floating header have no hamburger on desktop');
      await gotoPinned(page, '/', { headerVariant: variant });
      await expect(page.locator('header')).not.toHaveClass(/sticky|solid/);
      await page.locator('.mobile-menu-btn').click();
      const nav = page.locator('#mobile-nav');
      await expect(nav).toHaveClass(/active/);
      expect(await axeViolations(page, ['#mobile-nav'])).toEqual([]);
      const links = nav.locator('a');
      for (let i = 0; i < (await links.count()); i++) await expectReadableText(links.nth(i), `menu link ${i + 1}`);
      // The card is not the photo: its links keep the themed indicator (a white one would vanish on the card).
      await tabTo(page, nav.locator('a').nth(1), 'second menu link');
    });
  }

  test('contact section with the upload dropzone enabled', async ({ page }) => {
    await gotoPinned(page);
    expect(await axeViolations(page, ['#contact'])).toEqual([]);
  });

  test('contact section with the upload dropzone disabled and after a failed submit', async ({ page }) => {
    await gotoPinned(page);
    await fillToLimit(page);
    await page.locator('.contact-form button[type="submit"]').click(); // empty required fields -> error state
    await expect(page.locator('#contact-name-error')).toBeVisible();
    expect(await axeViolations(page, ['#contact'])).toEqual([]);
  });

  test('footer', async ({ page }) => {
    await gotoPinned(page);
    expect(await axeViolations(page, ['footer'])).toEqual([]);
  });
});
