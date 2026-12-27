const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-versions-browser-'));
  const cwd = path.join(dir, 'project');
  fs.mkdirSync(cwd);
  const file = path.join(cwd, 'notes.txt');
  fs.writeFileSync(file, 'original');
  fs.writeFileSync(path.join(cwd, 'archived.js'), 'module.exports = 1;');
  const projects = require('../projects')(path.join(dir, 'projects.json'));
  const baseTask = { id: 'base-task', title: 'Base task', detail: '', stage: 'planned', after: [], termId: '' };
  const project = projects.save({ name: 'Versions example', cwd, goal: 'Version a local project', termIds: [], tasks: [baseTask] });
  const hub = {
    terms:new Map(),index:new Map(),projectHarness:{get:()=>({})},
    baseDir: dir, config: { versionStorageDir: path.join(dir, 'versions') }, projects,
  };
  const { handleProjectRoutes } = require('../routes-projects').createProjectRoutes(hub);
  const fixture = await require('./browser-fixture')(projects, (url, req, res) => {
    if (!['/api/projects','/api/projects/lifecycle'].includes(url.pathname)) return false;
    if (req.method === 'GET' && failList) {
      res.writeHead(503); res.end('{"error":"offline"}'); return true;
    }
    return handleProjectRoutes(url.pathname, url, req, res, async () => {
      let data = '';
      for await (const chunk of req) data += chunk;
      return JSON.parse(data);
    }, (response, code, data) => {
      response.writeHead(code, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(data));
    }, () => true);
  });
  let browser, failList=false;
  try {
    browser = await chromium.launch({ args:['--disable-gpu'] });
    const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(fixture.url+'/?t=fixture#projects:'+project.id+':board');
    const create=page.locator('#projectCreateVersion');
    await create.waitFor();
    failList=true;
    await create.click();
    const number=page.locator('dialog[open] input[name=version]');
    await number.waitFor();
    assert.equal(await number.inputValue(),'1.0.0');
    assert.equal(await number.evaluate(el=>el===document.activeElement),true);
    await number.press('Enter');
    await page.waitForURL(/:board:1\.0\.0$/);
    const current=projects.list()[0];
    assert.equal(current.versions.length,1);
    assert.equal(fs.readFileSync(path.join(current.versions[0].workspace,'notes.txt'),'utf8'),'original');
    await create.click();
    await number.waitFor();
    assert.equal(await number.inputValue(),'1.0.1');
    await page.keyboard.press('Escape');
    failList=false;
    for(const [label,prefix] of [['프로젝트 보관','[보관]'],['보관에서 복원','[일시정지]'],['자동 실행 재개','Versions']]){
      await page.locator('#projectMore').click();
      await page.getByText(label,{exact:true}).first().click();
      await page.getByRole('button',{name:'확인',exact:true}).last().click();
      await page.waitForFunction(prefix=>document.querySelector('#projectPick option:checked')?.textContent.startsWith(prefix),prefix,{timeout:3500}).catch(async e=>{
        console.log(label,await page.locator('#projectPick option:checked').allTextContents(),projects.list()[0].pausedAt,errors,
          await page.locator('.toast').allTextContents());
        throw e;
      });
    }
    assert.deepEqual(errors,[]);
    console.log('PASS mobile create without list refresh');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
