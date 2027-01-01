// Appium drives Safari inside the iPhone simulator. Its cookie belongs to a disposable test owner.
'use strict';

const assert = require('node:assert/strict');

module.exports = async function checkIphoneSafari(base, cookies) {
  const endpoint = new URL(process.env.PKM_ONE_IOS_DRIVER_URL);
  assert.equal(endpoint.hostname, '127.0.0.1');

  async function command(method, path, body, timeout = 60000) {
    const response = await fetch(new URL(path, endpoint), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout)
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(method + ' ' + path + ': ' + value.message);
    return value;
  }

  const { sessionId } = await command('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        platformName: 'iOS',
        browserName: 'Safari',
        'appium:automationName': 'XCUITest',
        'appium:udid': process.env.PKM_IOS_UDID,
        'appium:deviceName': process.env.PKM_IOS_DEVICE_NAME,
        'appium:platformVersion': process.env.PKM_IOS_VERSION,
        'appium:safariInitialUrl': base + '/one/',
        'appium:autoAcceptAlerts': true,
        'appium:wdaLaunchTimeout': 180000,
        'appium:webviewConnectTimeout': 90000,
        'appium:newCommandTimeout': 120
      }
    }
  }, 420000);

  const session = '/session/' + sessionId;
  const run = (script, ...args) => command('POST', session + '/execute/sync', { script, args });
  const navigate = url => command('POST', session + '/url', { url });
  async function click(selector) {
    const element = await command('POST', session + '/element', { using: 'css selector', value: selector });
    await command('POST', session + '/element/' + element['element-6066-11e4-a52e-4f735466cecf'] + '/click', {});
  }

  try {
    await navigate(base + '/one/');
    for (const { name, value, path, secure, httpOnly } of cookies) {
      await command('POST', session + '/cookie', { cookie: { name, value, path, secure, httpOnly } });
    }
    await navigate(base + '/one/creative');
    const info = await command('POST', session + '/execute/async', {
      script: `
        const done = arguments[arguments.length - 1];
        Promise.all([
          document.fonts.load('400 16px "PKM Thai"', 'ภาษาไทย'),
          document.fonts.load('700 16px "PKM Thai"', 'ภาษาไทย'),
          document.fonts.load('400 16px "PKM Latin"', 'PKM 123'),
          document.fonts.load('700 16px "PKM Latin"', 'PKM 123')
        ]).then(faces => done({
          agent: navigator.userAgent,
          viewport: innerWidth,
          scroll: document.documentElement.scrollWidth,
          fonts: faces.every(group => group.length && group.every(face => face.status === 'loaded')),
          tools: document.querySelectorAll('form[data-tool]').length
        }), error => done({ error: error.message }));
      `,
      args: []
    });
    assert.match(info.agent ?? '', /iPhone.*Safari/, JSON.stringify(info));
    assert.equal(info.tools, 5);
    assert.equal(info.fonts, true);
    assert.ok(info.viewport <= 500 && info.scroll <= info.viewport + 1, JSON.stringify(info));
    console.log('Native iPhone Simulator Safari:', info.agent, 'viewport', info.viewport);

    const sample = 'PKM QA · ข้อมูลตัวอย่าง 123';
    for (const tool of ['presentation', 'website', 'content', 'research', 'workflow']) {
      await click('a[href="#' + tool + '"]');
      const form = 'form[data-tool="' + tool + '"]';
      await run(`
        for (const field of document.querySelector(arguments[0]).elements) {
          if (field.matches('input,textarea')) field.value = arguments[1];
        }
      `, form, sample);
      await click(form + ' button[type=submit]');
      const file = await command('POST', session + '/execute/async', {
        script: `
          const done = arguments[arguments.length - 1];
          const result = document.querySelector(arguments[0]);
          const link = result.querySelector('a[download]');
          if (result.hidden || !link.hasAttribute('href')) return done(null);
          fetch(link.href).then(file => file.text()).then(text => done({
            name: link.download,
            text,
            fontSize: parseFloat(getComputedStyle(document.querySelector(arguments[1] + ' input')).fontSize),
            width: document.documentElement.scrollWidth,
            viewport: innerWidth
          }), () => done(null));
        `,
        args: ['#' + tool + ' .result', form]
      });
      assert.equal(file?.name, 'PKM_ONE_' + tool + '_draft.txt');
      assert.ok(file.text.includes(sample));
      assert.ok(file.fontSize >= 16);
      assert.ok(file.width <= file.viewport + 1, JSON.stringify(file));
      await click(form + ' button[type=reset]');
      assert.equal(await run('return document.querySelector(arguments[0]).hidden', '#' + tool + ' .result'), true);
      await click('#' + tool + ' .back');
      console.log('PASS Native Safari', tool, 'preview, UTF-8 download content and reset');
    }
  } finally {
    await command('DELETE', session);
  }
};
