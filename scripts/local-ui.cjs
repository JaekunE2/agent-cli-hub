'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../hub/node_modules/playwright');
const base = 'http://127.0.0.1:7777';
const files = new Set(['app.js','project-plan-form.js','switch-gpu-ui.js','gemini-chat-ui.js','gemini-chat-settings.js','project-leader-ui.js','vault.js','schedules-ui.js','plugin-host.js','hub-integrity-ui.js','chat-progress-view.js','calendar.js','apps-ui.js', 'usage-ui.js', 'slash-actions.js', 'hub-ops-ui.js', 'structured-chat-ui.js', 'app-core.js', 'chat-ui.js','chat-queue-ui.js', 'chat-composer.js', 'terminals-ui.js', 'terminal-chat-controls.js','sidebar-ui.js','workspace-folder-edit.js','workspace-panel.js','memory-controls.js','memory-skills.js','home-terms-ui.js','git-review-ui.js','project-floorplan.js','chat-work-card.js','chat-answer.js','interactive-ux.js','components.css','styles.css']);

async function open() {
  const ticket = fs.readFileSync(0, 'utf8');
  if (!/^[a-f0-9]{64}$/.test(ticket)) throw Error();
  const check = process.env.HUB_UI_CHECK === '1';
  const installed = check && process.env.HUB_CHECK_INSTALLED === '1';
  const browser = await chromium.launch({headless:check, args:['--disable-gpu']});
  const context = await browser.newContext({viewport:null, serviceWorkers:process.env.HUB_PUSH_CHECK?'allow':'block'});
  const auth = await context.request.get(base+'/?launch='+ticket,{maxRedirects:0});
  if (auth.status() !== 303) throw Error();
  await auth.dispose();
  const loaded = new Set();
  // The desktop-only Pickle inbox requires native auth. Browser sessions use cookies.
  if (!installed) await context.route(url => url.origin === base && url.pathname === '/plugins/pickle/ui.js',
    route => route.fulfill({contentType:'text/javascript',body:'// Desktop-only plugin'}));
  if (!installed) await context.route(url => url.origin === base && url.pathname === '/', route => {
    const url = new URL(route.request().url());
    url.searchParams.set('hubRetry','1');
    return route.continue({url:url.href});
  });
  if (!installed) await context.route(url => url.origin === base && files.has(url.pathname.slice(1)), async route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const file = path.join(__dirname, '../hub/public', name);
    if (!fs.lstatSync(file).isFile()) return route.abort();
    await route.fulfill({path:file, contentType:name.endsWith('.css')?'text/css':'text/javascript; charset=utf-8',
      headers:{'cache-control':'no-store'}});
    loaded.add(name);
  });
  const page = await context.newPage();
  let errors = 0;
  page.on('pageerror', e => {errors++; if(check) console.log('page error',e.name);});
  if(check) page.on('response',r=>{
    const name=new URL(r.url()).pathname;
    if(r.status()>=400) console.log(r.status(),name.replace(/[^a-zA-Z./_-]/g,'').slice(0,52));
  });
  page.on('console', msg => { if (msg.type() === 'error') {errors++; if(check) console.log('console',msg.text().match(/Failed to load resource|Refused to|Content Security Policy|TypeError|ReferenceError/)?.[0]||'other');} });
  const response = await page.goto(base+(installed?'/':'/?hubRetry=1'),{waitUntil:'load'});
  // An older installed Hub still serves its own index and has no skill-learning endpoint.
  if (!installed && !loaded.has('memory-skills.js') && !await page.locator('script[src^="/memory-skills.js"]').count()) files.delete('memory-skills.js');
  async function verifyInstalled(){
    for(const name of files){
      const r=await context.request.get(base+'/'+name);
      // The installer packages Git blobs (LF) while Windows checkouts can use CRLF.
      const source=fs.readFileSync(path.join(__dirname,'../hub/public',name),'utf8');
      if(!r.ok()||(await r.text()).replaceAll('\r\n','\n')!==source.replaceAll('\r\n','\n')) {
        console.log('UI mismatch',name);
        await browser.close();
        throw Error();
      }
      await r.dispose();
      loaded.add(name);
    }
    console.log('Installed UI verified',loaded.size);
  }
  if(installed) await verifyInstalled();
  await page.waitForSelector('#view > *',{timeout:15000});
  if (!response.ok() || loaded.size !== files.size) {
    console.log('Missing UI',response.status(),...[...files].filter(f=>!loaded.has(f)));
    await browser.close();
    throw Error();
  }
  if (check) {
    if(process.env.HUB_ACCOUNT_CHECK) {
      try { await require('./local-account-check.cjs')(page); }
      finally { await browser.close(); }
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_STATUS_CHECK || process.env.HUB_USAGE_CHECK) {
      if(process.env.HUB_USAGE_CHECK) await require('./local-usage-check.cjs').counts(page);
      else await require('./local-status-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_VAULT_CHECK) {
      await require('./local-vault-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_PUSH_CHECK) {
      await require('./local-push-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_RELAY_CHECK) {
      await require('./local-relay-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_HISTORY_CHECK) {
      await require('./local-history-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_APPS_CHECK) {
      await require('./local-apps-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    if(process.env.HUB_GIT_CHECK) {
      await require('./local-git-check.cjs')(page);
      await browser.close();
      if(errors) throw Error();
      return;
    }
    await require('./local-status-check.cjs')(page);
    await require('./local-ui-check.cjs')(page);
    await require('./local-mobile-check.cjs')(page);
    await require('./local-skip-check.cjs')(page);
    await require('./local-delivery-check.cjs')(page);
    await require('./local-system-check.cjs')(page);
    await require('./local-favorites-check.cjs')(page);
    loaded.clear();
    await page.setViewportSize({width:390,height:844});
    await page.reload();
    if(installed) await verifyInstalled();
    await page.waitForSelector('#view > *');
    if (loaded.size !== files.size || errors) process.exitCode=1;
    await browser.close();
  } else {
    await page.evaluate(() => { document.title = '[로컬 개발] ' + document.title; });
  }
  console.log('Local UI ready. Files:',loaded.size,'Errors:',errors);
  page.on('close', () => { if (!context.pages().length) browser.close(); });
}
open().catch(e => { console.error(e.name, e.stack?.match(/(?:local-[\w-]+\.cjs|[\w-]+\.js):\d+:\d+/g)?.slice(0,4)); console.error('Local UI failed. Check the running Hub and Playwright.'); process.exit(1); });