'use strict';
const { previewSite } = require('./preview-site');

function chromiumEngine() {
  let chromium;
  try { chromium=require(process.env.HUB_PLAYWRIGHT || 'playwright').chromium; }
  catch { throw Error('Hub 폴더에서 Playwright 의존성을 준비하세요.'); }
  if (!chromium?.executablePath || !require('node:fs').existsSync(chromium.executablePath()))
    throw Error('Hub PC에 검증용 Chromium이 필요합니다.');
  return chromium;
}

function previewSetup() {
  try { chromiumEngine(); return {ready:true}; }
  catch(error) {
    return {ready:false,reason:error.message,
      commands:[...(error.message.includes('Playwright')?['npm install --ignore-scripts --no-audit --no-fund']:[]),
        'node node_modules/playwright/cli.js install chromium']};
  }
}

async function openPreview(root, entry, recordDir, dynamic = false, automatic = false) {
  const chromium=chromiumEngine();
  const site = dynamic ? await require('./preview-node').nodeSite(root,entry) : await previewSite(root, entry);
  let browser, context, video;
  const incidents = [];
  const log = code => { if (incidents.length < 32) incidents.push(code); };
  async function close(saveTo) {
    try {
      await context?.close();
      if (video && saveTo) await video.saveAs(saveTo);
      await video?.delete();
    }
    finally { site.close(); await browser?.close(); }
  }
  try {
    browser = await chromium.launch({ chromiumSandbox: true });
    context = await browser.newContext({
      viewport: { width: 1280, height: 800 }, acceptDownloads: false, serviceWorkers: 'block',
      ...(recordDir && { recordVideo: { dir: recordDir, size: { width: 960, height: 600 } } }),
    });
    await context.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin !== site.origin || !site.dynamic && request.method() !== 'GET') {
        log('외부 요청 차단');
        return route.abort();
      }
      return route.continue({ headers: { ...request.headers(), 'x-preview': site.secret } });
    });
    await context.routeWebSocket(/.*/, ws => ws.close());
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    const network=require('./preview-network')(page,site);
    const stylesheets=automatic?null:require('./preview-sheets')(page,site);
    const resetErrors=require('./preview-diagnostics').observeErrors(page,site,log);
    function resetRequests(){network.reset();resetErrors();}
    page.on('dialog', dialog => dialog.dismiss().catch(() => {}));
    page.on('popup', popup => popup.close().catch(() => {}));
    video = page.video();
    if (!automatic && !(await page.goto(site.url))?.ok()) throw Error('시작 화면을 열 수 없습니다.');
    return { page, site, stylesheets, fresh:automatic, network, incidents, resetRequests, close, video, rules: new Map(), actions: [] };
  } catch (error) {
    await close();
    if(incidents.length)throw Error(incidents.join(' / ').slice(0,500));
    throw Error('브라우저 실행 실패 · Chromium 설치와 시작 파일을 확인하세요. ' + error.name);
  }
}
module.exports = { openPreview, chromiumEngine, previewSetup };
