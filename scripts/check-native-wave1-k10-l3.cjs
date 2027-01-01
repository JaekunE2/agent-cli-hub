'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const startServer = require('./native-server-fixture.cjs');
const seedUi = require('./native-ui-fixture.cjs');
const { chromium } = require('../hub/node_modules/playwright');

function seedTrackBHistory(home) {
  const claudeDir = path.join(home, '.claude', 'projects', 'wave1-l3');
  fs.mkdirSync(claudeDir, { recursive: true });
  const now = Date.now();
  const idOf = (i) => `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`;
  for (let i = 0; i < 52; i++) {
    const id = idOf(i);
    const ts = new Date(now - i * 60_000).toISOString();
    const file = path.join(claudeDir, `${id}.jsonl`);
    const lines = [
      JSON.stringify({ type: 'user', sessionId: id, timestamp: ts, cwd: home, message: { role: 'user', content: i === 0 ? '긴 한글 제목과 매우 긴 분기 배지가 한 줄로 고정되는지 테스트하는 세션입니다' : `L3 테스트 세션 #${i}` } }),
      JSON.stringify({ type: 'assistant', sessionId: id, timestamp: ts, message: { role: 'assistant', content: [{ type: 'text', text: `응답 #${i}` }], usage: { input_tokens: 100, output_tokens: 40 } } }),
    ];
    fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  }
}

function seedGroups(dir) {
  const groups = Array.from({ length: 22 }, (_, i) => ({
    id: `grp-${i}`,
    name: `그룹 ${i + 1}`,
    color: 'blue',
  }));
  const assign = {};
  for (let i = 0; i < 44; i++) assign[`sid:11111111-1111-4111-8111-${String(i).padStart(12, '0')}`] = `grp-${i % 22}`;
  fs.writeFileSync(path.join(dir, 'session-groups.json'), JSON.stringify({ version: 1, groups, assignments: assign, groupOrders: {} }), 'utf8');
}

async function measureStability() {
  let cls = 0;
  const shifts = [], mutations = [];
  const identify = node => {
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    if (!el) return '(detached)';
    const name = n => n.localName + (n.id ? '#' + n.id : [...n.classList].slice(0,3).map(c => '.' + c).join(''));
    return (el.parentElement ? name(el.parentElement) + ' > ' : '') + name(el);
  };
  const box = ({x,y,width,height}) => [x,y,width,height];
  const collect = entries => {
    for (const e of entries) if (!e.hadRecentInput) {
      cls += e.value;
      if (shifts.length < 12) shifts.push({
        atMs: Math.round(e.startTime - since), tick: ticks, value: e.value,
        sources: e.sources.map(s => ({ node: identify(s.node), from: box(s.previousRect), to: box(s.currentRect) }))
      });
    }
  };
  const obs = new PerformanceObserver(list => collect(list.getEntries()));
  obs.observe({ type: 'layout-shift', buffered: false });
  const brand = document.querySelector('#brandHome .brand-name');
  const brandState = () => ({
    prefix: getComputedStyle(brand.querySelector('.brand-prefix')).display,
    version: !!brand.querySelector('[data-hub-version]').textContent,
  });
  const headerBefore = brandState();
  const side = document.querySelector('#side');
  const beforeRows = [...side.querySelectorAll('.srow[data-key]')];
  const focused = side.querySelector('.sgrp-block [data-sec-fold]');
  focused.focus({preventScroll:true});
  let muts = 0;
  const mo = new MutationObserver(recs => {
    for (const r of recs) if (r.addedNodes.length || r.removedNodes.length) {
      muts++;
      if (mutations.length < 12) mutations.push({atMs: Math.round(performance.now()-since), node: identify(r.target)});
    }
  });
  mo.observe(side, { childList: true, subtree: true });
  const since = performance.now();
  let ticks = 0;
  do {
    renderSide(false);
    ticks++;
    await new Promise((r) => setTimeout(r, 1000));
  } while (performance.now() - since < 30000);
  mo.disconnect();
  collect(obs.takeRecords());
  obs.disconnect();
  const afterRows = [...side.querySelectorAll('.srow[data-key]')];
  const sameIdentity = beforeRows.length > 0 && beforeRows.length === afterRows.length && beforeRows.every((el, i) => el === afterRows[i]);
  const tabular = getComputedStyle(document.querySelector('#side .srow-s') || document.body).fontVariantNumeric;
  return { cls, shifts, headerBefore, headerAfter: brandState(), childMuts: muts, mutations, sameIdentity, tabular, ticks, focus: document.activeElement === focused };
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-wave1-qa-'));
  const home = path.join(dir, 'home');
  const vault = path.join(dir, 'vault');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(path.join(vault, 'skills', 'demo-skill'), { recursive: true });
  fs.writeFileSync(path.join(vault, 'skills', 'demo-skill', 'SKILL.md'), '---\nname: demo-skill\ndescription: >\n  multiline demo skill\n---\n\n# Demo Skill\n\nBody.\n', 'utf8');
  fs.writeFileSync(path.join(vault, 'manifest.json'), JSON.stringify({ skills: { 'demo-skill': { enabled: true, targets: ['claude', 'codex', 'agy'] } } }), 'utf8');

  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  seedUi(dir, true);
  seedTrackBHistory(dir);
  seedGroups(dir);
  fs.writeFileSync(path.join(dir, 'data', 'unified-vault.json'), JSON.stringify({ vaultDir: vault }), 'utf8');

  const prevEnv = {
    USERPROFILE: process.env.USERPROFILE,
    HOME: process.env.HOME,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HUB_VAULT_DIR: process.env.HUB_VAULT_DIR,
  };
  Object.assign(process.env, { USERPROFILE: dir, HOME: dir, APPDATA: dir, LOCALAPPDATA: dir, HUB_VAULT_DIR: vault });

  let server = null;
  let browser = null;
  const results = {};
  try {
    server = await startServer(dir, key, null, null, true);
    const headers = { 'x-token': key };

    // API Check #2: /api/recent timing & P95
    const times = [];
    let lastRecent = null;
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      const res = await server.api('recent?n=100&branches=1', { headers });
      assert.equal(res.status, 200, 'recent status');
      lastRecent = await res.json();
      times.push(performance.now() - t0);
    }
    const firstMs = Math.round(times[0]);
    times.sort((a, b) => a - b);
    const p95 = times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)];
    assert.ok(lastRecent?.timing && typeof lastRecent.timing.totalMs === 'number', 'recent timing missing');
    assert.ok(lastRecent.sessions.length >= 50);
    results.recentApi = { firstMs, p95Ms: Math.round(p95 * 10) / 10, timing: lastRecent.timing };

    // API Check #2: /api/overview timing
    const ov = await (await server.api('overview', { headers })).json();
    assert.ok(ov?.timing && typeof ov.timing.totalMs === 'number', 'overview timing missing');
    results.overviewTiming = ov.timing;

    // API Check #1: /api/vault/dir + /api/vault/skill-check/env & local check
    const bindVault = await server.api('vault/dir', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ vaultDir: vault }),
    });
    assert.equal(bindVault.status, 200, 'vault/dir status');
    const envRes = await server.api('vault/skill-check/env', { headers });
    assert.equal(envRes.status, 200, 'skill-check/env status');
    const envJson = await envRes.json();
    assert.equal(typeof envJson.skillevaluatorReady, 'boolean');
    assert.ok(Array.isArray(envJson.availableRunners) && envJson.availableRunners.includes('local'));
    results.skillCheckEnv = { uvx: envJson.uvx, skillevaluatorReady: envJson.skillevaluatorReady, runner: envJson.runner };

    const cfgRes = await server.api('vault/skill-check/config', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ runner: 'local' }),
    });
    assert.equal(cfgRes.status, 200, 'skill-check/config status');

    const localCheck = await server.api('vault/skill/check', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'demo-skill' }),
    });
    const localJson = await localCheck.json();
    assert.equal(localCheck.status, 200, 'local skill check status: ' + JSON.stringify(localJson));
    assert.ok(localJson.check && localJson.check.engine === 'local', 'expected local engine report: ' + JSON.stringify(localJson));
    results.localSkillCheck = { status: localJson.check.status, score: localJson.check.score, engine: localJson.check.engine };

    // API Check #53: /api/projects/cli-options
    const optRes = await server.api('projects/cli-options', { headers });
    assert.equal(optRes.status, 200, 'cli-options status');
    const optJson = await optRes.json();
    const opts = optJson.options || optJson.clis || {};
    assert.ok(opts.codex && opts.claude && opts.agy, 'cli-options missing CLIs: ' + JSON.stringify(Object.keys(optJson)));
    results.cliOptions = Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, { models: (v.models || []).length }]));

    // API Check #40: /api/shared-library global auto-learning default persistence
    const libPost = (body) => server.api('shared-library', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const libList1 = await (await libPost({ action: 'list' })).json();
    const autoRes = await libPost({ action: 'auto-learning', binding: libList1.binding, agent: 'codex', includeRequests: true });
    assert.equal(autoRes.status, 200, 'shared-library auto-learning status');
    const libList2 = await (await libPost({ action: 'list' })).json();
    assert.equal(libList2.defaultAgent, 'codex', 'defaultAgent did not persist: ' + JSON.stringify(libList2));
    assert.equal(libList2.defaultIncludeRequests, true, 'defaultIncludeRequests did not persist');
    results.sharedWikiAutoLearning = { defaultAgent: libList2.defaultAgent, defaultIncludeRequests: libList2.defaultIncludeRequests };

    // Browser QA (Playwright K10 / L3)
    browser = await chromium.launch({ headless: true, args: ['--disable-gpu'] });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    const base = `http://127.0.0.1:${server.port}`;
    await page.goto(`${base}/?t=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
    try {
      await page.waitForSelector('#side .srow', { timeout: 10000 });
    } catch (e) {
      const diag = await page.evaluate(() => ({
        title: document.title,
        bodyLen: document.body.innerText.length,
        sideText: (document.querySelector('#side')?.innerText || '').slice(0, 400),
        sideHtmlLen: (document.querySelector('#side')?.innerHTML || '').length,
        recentLen: typeof state !== 'undefined' ? (state.recent?.length ?? -1) : -2,
        recentErr: typeof state !== 'undefined' ? state.recentError : null,
      }));
      console.error('WAIT_SROW_DIAG', JSON.stringify({ recentItems: (lastRecent?.sessions || lastRecent?.recent || lastRecent?.items || []).length, lastRecentKeys: Object.keys(lastRecent || {}), diag, consoleErrors, pageErrors }));
      throw e;
    }
    await page.waitForTimeout(400);

    // #65: window.HUB_BULLET_PROMPT smoke test inside live page
    const bulletPrompt = await page.evaluate(() => window.HUB_BULLET_PROMPT?.([
      '? 사내 PC에 공유할 화면이 있나요?',
      '• 전체 화면 공유',
      '• 특정 창만 공유',
      '• 공유하지 않기',
    ]));
    assert.ok(bulletPrompt && bulletPrompt.choices.length === 3, 'HUB_BULLET_PROMPT failed: ' + JSON.stringify(bulletPrompt));
    results.bulletPrompt = { choices: bulletPrompt.choices.length, selectedIndex: bulletPrompt.selectedIndex };

    // #45 & #55: Uniform .srow height & hover underline === none
    const rowStats = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#side .side-history .srow')].slice(0, 20);
      const hs = rows.map((r) => Math.round(r.getBoundingClientRect().height * 10) / 10);
      return { count: rows.length, min: Math.min(...hs), max: Math.max(...hs), diff: Math.round((Math.max(...hs) - Math.min(...hs)) * 10) / 10 };
    });
    assert.ok(rowStats.count >= 1, 'Expected session rows');
    assert.ok(rowStats.diff <= 1.5, 'Row height variance too large: ' + JSON.stringify(rowStats));
    results.srowHeights = rowStats;

    const firstRow = page.locator('#side .side-history .srow').first();
    await firstRow.hover();
    const textDeco = await firstRow.evaluate((el) => {
      const parts = [el, el.querySelector('.srow-open'), el.querySelector('.srow-t'), el.querySelector('.srow-s')].filter(Boolean);
      return parts.map((p) => getComputedStyle(p).textDecorationLine);
    });
    assert.ok(textDeco.every((d) => d === 'none'), 'Unexpected hover underline: ' + JSON.stringify(textDeco));
    results.hoverUnderline = textDeco;

    // #51: Group collapse latency < 50ms
    assert.ok(await page.locator('#side .sgrp-block').count() >= 20);
    {
      const foldMs = await page.evaluate(async () => {
        const btn = document.querySelector('#side .sgrp-block [data-sec-fold]');
        const blk = btn.closest('.sgrp-block');
        const body = blk.querySelector('.sgrp-body');
        const t0 = performance.now();
        btn.click();
        const ms = performance.now() - t0;
        return { ms: Math.round(ms * 10) / 10, expanded: btn.getAttribute('aria-expanded'), hidden: body ? body.hidden : null };
      });
      assert.ok(foldMs.ms < 50, 'Group fold too slow: ' + JSON.stringify(foldMs));
      assert.equal(foldMs.expanded, 'false');
      results.groupFold = foldMs;
    }

    // #10 & #46: Poll stability (CLS & DOM node identity)
    await page.waitForTimeout(650);
    const stability = await page.evaluate(measureStability);
    if (stability.cls || stability.childMuts) console.error('POLL_DIAG', JSON.stringify(stability));
    assert.equal(stability.cls, 0, 'Unexpected CLS: ' + stability.cls);
    assert.equal(stability.headerAfter.prefix, stability.headerBefore.prefix, 'Header prefix shifted during update');
    assert.equal(stability.childMuts, 0, 'Unchanged renderSide mutated childList: ' + stability.childMuts);
    assert.equal(stability.sameIdentity, true, 'Row DOM identity lost on unchanged renderSide');
    assert.ok(stability.focus, 'Focus lost during polling');
    results.pollStability = stability;

    // #47: Open sessions filter flat (no branch ancestor nesting)
    const liveBtn = page.locator('[data-rfilt="live"]');
    if (await liveBtn.count()) {
      await liveBtn.click();
      await page.waitForTimeout(100);
      const nestedCount = await page.locator('#side [data-branch-original]').count();
      assert.equal(nestedCount, 0, 'Synthetic parent row leaked into live filter');
      results.liveFlatNested = nestedCount;
    }

    // #48: Relay alert wave CSS rule present
    const hasRelayWave = await page.evaluate(() => {
      const sheets = [...document.styleSheets];
      let found = false;
      for (const sh of sheets) {
        try {
          for (const r of sh.cssRules) {
            if (r.cssText && r.cssText.includes('assistant-alert-wave')) found = true;
          }
        } catch {}
      }
      return found;
    });
    assert.equal(hasRelayWave, true, 'Missing assistant-alert-wave CSS keyframes');
    results.relayWaveCss = hasRelayWave;

    // #59: Double-pill suppression CSS rule present
    const hasWorkingFix = await page.evaluate(() => {
      for (const sh of document.styleSheets) {
        try {
          for (const r of sh.cssRules) {
            if (r.cssText && r.cssText.includes('chat-working-text')) return true;
          }
        } catch {}
      }
      return false;
    });
    assert.equal(hasWorkingFix, true, 'Missing chat-working-text CSS rule');
    results.workingPillCss = hasWorkingFix;

    // Mobile 390x844 overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, 'Mobile overflow: ' + overflow);
    results.mobileOverflow = overflow;

    // Ignore benign failed favicon/relay/usage offline fetches if any; assert 0 pageerrors
    assert.equal(pageErrors.length, 0, 'Page errors: ' + JSON.stringify(pageErrors));
    results.consoleErrors = consoleErrors;
    results.pageErrors = pageErrors.length;

    assert.ok(p95 < 100, 'recent P95 over 100ms: '+JSON.stringify(results.recentApi));
    assert.deepEqual(consoleErrors, []);
    console.log('WAVE1_K10_L3_OK', JSON.stringify(results));
  } finally {
    if (browser) await browser.close();
    if (server) await server.stop(true);
    Object.assign(process.env, prevEnv);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
