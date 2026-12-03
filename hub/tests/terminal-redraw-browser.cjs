const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
const wait = async (fn) => {
  for (let i = 0; i < 100; i++) {
    const result = fn();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw Error('Timed out waiting for terminal viewer event');
};
(async () => {
  const events = [];
  const app = await fixture({ list: () => [], hidden: () => new Set() });
  app.ws.on('connection', (socket, req) => {
    const url = new URL(req.url, app.url);
    if (url.pathname !== '/ws/term' || url.searchParams.has('preview')) return;
    const connection = {socket, events: []};
    events.push(connection);
    socket.on('message', raw => connection.events.push(JSON.parse(raw)));
  });
  let browser;
  try {
    browser = await chromium.launch();
    for (let round = 1; round <= 3; round++) {
      const page = await browser.newPage({ viewport: {width: 1520, height: 850} });
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      await page.goto(app.url + '/?t=fixture&open=t:2&tab=screen');
      await page.waitForFunction(() => booted && String(state.sel.id) === '2');
      const connection = await wait(() => events.at(-1)?.events.some(e => e.type === 'resize') && events.at(-1));
      const size = () => connection.events.filter(e => e.type === 'resize').at(-1).cols;
      const wide = size();
      await page.setViewportSize({width: 460, height: 680});
      await wait(() => size() < wide);
      const narrow = size();
      await page.setViewportSize({width: 1520, height: 850});
      await wait(() => size() > narrow);
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', {configurable: true, value: true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await wait(() => connection.events.some(e => e.type === 'viewer' && e.visible === false));
      const hiddenAt = connection.events.length;
      await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await wait(() => connection.events.slice(hiddenAt).some(e => e.type === 'viewer' && e.visible === true));
      connection.socket.close(1012, 'test reconnect');
      const replacement = await wait(() => events.at(-1) !== connection &&
        events.at(-1).events.some(e => e.type === 'viewer' && e.visible) && events.at(-1));
      await page.locator('.xterm-helper-textarea').focus();
      await page.keyboard.type('z');
      await wait(() => replacement.events.some(e => e.type === 'input'));
      assert.deepEqual(replacement.events.filter(e => e.type === 'input').map(e => e.data), ['z']);
      await page.evaluate(() => select(state.sel, 'chat', true));
      await wait(() => replacement.socket.readyState === 3);
      const count = events.length;
      await page.evaluate(() => select(state.sel, 'screen', true));
      await wait(() => events.length > count && events.at(-1).events.some(e => e.type === 'resize'));
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({round, wide, narrow, hidden: true, visible: true, reconnected: true, attachedAgain: true}));
      await page.close();
    }
  } finally { await browser?.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
