'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const tools = ['presentation', 'website', 'content', 'research', 'workflow'];
const sample = 'PKM QA · ข้อมูลตัวอย่าง 123';
const widths = [320, 390, 768, 1440];

async function checkFontsAndReflow(page) {
  const details = await page.evaluate(async () => {
    const families = [
      ['PKM Thai', 'ภาษาไทย'],
      ['PKM Latin', 'English 123']
    ];
    const faces = await Promise.all(families.flatMap(([family, text]) =>
      [400, 700].map(weight => document.fonts.load(`${weight} 16px "${family}"`, text))
    ));
    const root = document.documentElement;
    const family = getComputedStyle(document.body).fontFamily;
    return {
      loaded: faces.every(group => group.length && group.every(face => face.status === 'loaded')),
      family,
      viewport: root.clientWidth,
      content: root.scrollWidth
    };
  });
  assert.equal(details.loaded, true, 'Both weights of both PKM fonts must load');
  assert.match(details.family, /PKM Latin.*PKM Thai/);
  assert.ok(details.content <= details.viewport + 1, 'Horizontal overflow: ' + JSON.stringify(details));
}

async function checkKeyboardAndZoom(page) {
  await page.setViewportSize({ width: 640, height: 900 });
  await page.goto('/one/creative');
  const first = page.locator('a[href="#presentation"]');
  await first.focus();
  assert.equal(await first.evaluate(link => getComputedStyle(link).outlineStyle), 'solid');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement === document.querySelector('#presentation h2'));
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('name'), 'audience');

  const zoom = await page.evaluate(() => {
    document.documentElement.style.zoom = '200%';
    const field = document.querySelector('#presentation input');
    const bounds = field.getBoundingClientRect();
    return { left: bounds.left, right: bounds.right, width: innerWidth };
  });
  assert.ok(zoom.left >= 0 && zoom.right <= zoom.width + 1, 'Overflows at 200% CSS zoom');
  await page.locator('#presentation .back').press('Enter');
  await page.waitForFunction(() => document.activeElement === document.querySelector('#home h1'));
}

module.exports = async function checkCreative(browser, baseURL, cookies, verifyClipboard) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true, reducedMotion: 'reduce' });
  try {
    await context.addCookies(cookies);
    if (verifyClipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
    const page = await context.newPage();
    const errors = [];
    const submissions = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (request.method() !== 'GET' && request.method() !== 'HEAD') submissions.push(request.method());
    });

    await checkKeyboardAndZoom(page);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal((await page.goto('/one/creative')).status(), 200);
      await checkFontsAndReflow(page);

      for (const tool of tools) {
        await page.locator('a[href="#' + tool + '"]').click();
        const form = page.locator('form[data-tool="' + tool + '"]');
        const result = page.locator('#' + tool + ' .result');
        const fields = form.locator('input,textarea');
        assert.ok(await fields.first().evaluate(field => parseFloat(getComputedStyle(field).fontSize) >= 16));
        await checkFontsAndReflow(page);
        await form.locator('button[type=submit]').click();
        assert.equal(await result.isVisible(), false, 'Required fields must block preview');
        for (const field of await fields.all()) await field.fill(sample);
        await form.locator('button[type=submit]').click();
        const preview = await result.locator('pre').innerText();
        assert.ok(preview.includes(sample), tool + ' must preserve Thai text and digits');

        await result.locator('.copy').click();
        const copyStatus = result.getByRole('status');
        if (verifyClipboard) {
          await copyStatus.getByText('คัดลอกแล้ว', { exact: true }).waitFor();
          // Windows clipboard text uses CRLF even when the source is LF.
          const copied = await page.evaluate(() => navigator.clipboard.readText());
          assert.equal(copied.replace(/\r\n/g, '\n'), preview);
        } else {
          await copyStatus.getByText(/^(คัดลอกแล้ว|เลือกข้อความแล้ว)/).waitFor();
          if ((await copyStatus.innerText()).startsWith('เลือกข้อความแล้ว')) {
            assert.equal(await page.evaluate(() => getSelection().toString()), preview);
          }
        }

        const [download] = await Promise.all([
          page.waitForEvent('download'),
          result.locator('.save').click()
        ]);
        assert.equal(download.suggestedFilename(), 'PKM_ONE_' + tool + '_draft.txt');
        assert.equal(fs.readFileSync(await download.path(), 'utf8'), '\ufeff' + preview);

        await form.locator('button[type=reset]').click();
        assert.equal(await result.isVisible(), false);
        assert.equal(await fields.first().inputValue(), '');
        assert.equal(await result.locator('.save').getAttribute('href'), null);
        await page.locator('#' + tool + ' .back').click();
      }
      console.log('PASS Creative Workspace', width, 'px / five tools / Thai + Latin regular and bold');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(submissions, [], 'Draft data must stay in the browser');
    console.log('PASS focus, keyboard, 200% CSS reflow, validation, preview, reset, UTF-8 export' +
      (verifyClipboard ? ', clipboard' : ''));
  } finally {
    await context.close();
  }
};
