const { chromium, devices } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const run = require('./desktop-bridge-checks');

(async () => {
  const fixture = await require('./browser-fixture')({ list: () => [], hidden: () => new Set() });
  try {
    for (const channel of ['chrome', 'msedge']) {
      const browser = await chromium.launch({
        channel,
        args: ['--disable-gpu', '--no-proxy-server', '--host-resolver-rules=MAP ach-fixture.test 127.0.0.1'],
      });
      const open = options => browser.newPage({ serviceWorkers: 'block', ...options });
      try {
        await run(await open(), fixture.url, false);
        if (channel === 'chrome') {
          await run(await open({ deviceScaleFactor: 2 }), fixture.url, true);
          const mobile = await open(devices['Pixel 7']);
          await run(mobile, fixture.url.replace('127.0.0.1', 'ach-fixture.test'), false);
        }
      } finally { await browser.close(); }
    }
    console.log('PASS Chrome, Edge, mobile remote origin, and native bridge adapter');
  } finally { await fixture.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
