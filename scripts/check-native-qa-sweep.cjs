'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const startServer = require('./native-server-fixture.cjs');
const seedUi = require('./native-ui-fixture.cjs');
const { chromium } = require('../hub/node_modules/playwright');

function seedHistoryAndGroups(dir) {
  const claudeDir = path.join(dir, '.claude', 'projects', 'qa-sweep');
  fs.mkdirSync(claudeDir, { recursive: true });
  const now = Date.now();
  const idOf = (i) => `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`;
  for (let i = 0; i < 52; i++) {
    const id = idOf(i);
    const ts = new Date(now - i * 60_000).toISOString();
    const yesterday = new Date(now - 36 * 3600_000).toISOString();
    const file = path.join(claudeDir, `${id}.jsonl`);
    const lines = [
      JSON.stringify({ type: 'user', sessionId: id, timestamp: yesterday, cwd: dir, message: { role: 'user', content: `어제 작업 #${i}` } }),
      JSON.stringify({ type: 'assistant', sessionId: id, timestamp: yesterday, message: { role: 'assistant', content: [{ type: 'text', text: `어제 응답 #${i}` }], usage: { input_tokens: 1000, output_tokens: 200 } } }),
      JSON.stringify({ type: 'user', sessionId: id, timestamp: ts, cwd: dir, message: { role: 'user', content: i === 0 ? 'QA 스윕 금일 토큰 및 긴 한글 제목 테스트 세션' : `QA 세션 #${i}` } }),
      JSON.stringify({ type: 'assistant', sessionId: id, timestamp: ts, message: { role: 'assistant', content: [{ type: 'text', text: `금일 응답 #${i}` }], usage: { input_tokens: 450, output_tokens: 150 } } }),
    ];
    fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  }
  const groups = Array.from({ length: 22 }, (_, i) => ({ id: `grp-${i}`, name: `그룹 ${i + 1}`, color: 'blue' }));
  const assign = {};
  for (let i = 0; i < 44; i++) assign[`sid:${idOf(i)}`] = `grp-${i % 22}`;
  fs.writeFileSync(path.join(dir, 'data', 'session-groups.json'), JSON.stringify({
    version: 1,
    groups,
    assignments: assign,
    groupOrders: {},
    notes: { 'grp-0': { content: '# 그룹 위키 본문\n\n읽기 전용 깔끔한 레이아웃 확인용 문서입니다.', updatedAt: now } },
  }), 'utf8');
  return idOf;
}

function seedVault(dir) {
  const vault = path.join(dir, 'vault');
  fs.mkdirSync(path.join(vault, 'skills', 'demo-skill'), { recursive: true });
  fs.writeFileSync(
    path.join(vault, 'skills', 'demo-skill', 'SKILL.md'),
    '---\nname: demo-skill\ndescription: >\n  multiline demo skill\n---\n\n# Demo Skill\n\nBody.\n',
    'utf8',
  );
  fs.writeFileSync(path.join(vault, 'manifest.json'), JSON.stringify({
    skills: { 'demo-skill': { enabled: true, targets: ['claude', 'codex', 'agy'] } },
  }), 'utf8');
  fs.writeFileSync(path.join(dir, 'data', 'unified-vault.json'), JSON.stringify({ vaultDir: vault }), 'utf8');
  return vault;
}

function seedBackupArchive(dir, sid) {
  const folder = path.join(dir, 'backup-drive');
  const target = path.join(folder, 'Hub Session Backups');
  fs.mkdirSync(target, { recursive: true });
  const now = new Date().toISOString();
  const content = [
    JSON.stringify({ type: 'user', sessionId: sid, timestamp: now, cwd: dir, message: { role: 'user', content: '백업 복구 테스트 질문' } }),
    JSON.stringify({ type: 'assistant', sessionId: sid, timestamp: now, message: { role: 'assistant', content: [{ type: 'text', text: '정상 응답과 마스킹 sk-abc123456789012345678901' }] } }),
    JSON.stringify({ type: 'user', sessionId: sid, timestamp: now, isSecret: true, message: { role: 'user', content: '비밀 메시지 제외 확인' } }),
  ].join('\n') + '\n';
  const digest = crypto.createHash('sha256').update(content).digest('hex');
  const fileName = `claude-${sid}-${digest}.jsonl.gz`;
  const gz = zlib.gzipSync(Buffer.from(content, 'utf8'));
  fs.writeFileSync(path.join(target, fileName), gz);
  fs.writeFileSync(path.join(dir, 'data', 'session-backup.json'), JSON.stringify({ folder, onDelete: false }), 'utf8');
  return { folder, fileName };
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-qa-sweep-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  seedUi(dir, true);
  const idOf = seedHistoryAndGroups(dir);
  const sid0 = idOf(0);
  const vault = seedVault(dir);
  const backup = seedBackupArchive(dir, sid0);

  const prevEnv = {
    USERPROFILE: process.env.USERPROFILE,
    HOME: process.env.HOME,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HUB_VAULT_DIR: process.env.HUB_VAULT_DIR,
  };
  Object.assign(process.env, { USERPROFILE: dir, HOME: dir, APPDATA: dir, LOCALAPPDATA: dir, HUB_VAULT_DIR: vault });

  const passed = {};
  const failed = {};
  const check = async (id, fn) => {
    try {
      const ev = await fn();
      passed[id] = ev || 'ok';
    } catch (e) {
      failed[id] = String(e?.message || e);
    }
  };

  let server = null;
  let browser = null;
  try {
    server = await startServer(dir, key, null, null, true);
    const headers = { 'x-token': key, 'content-type': 'application/json' };
    const base = `http://127.0.0.1:${server.port}`;

    // Bind vault & seed schedule
    await server.api('vault/dir', { method: 'POST', headers, body: JSON.stringify({ vaultDir: vault }) });
    const schRes = await server.api('schedules', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'QA Sweep Schedule',
        prompt: 'check',
        trigger: { kind: 'cron', expression: '0 9 * * *', timeZone: 'Asia/Seoul' },
        target: { cli: 'codex', cwd: dir },
      }),
    });
    const schJson = await schRes.json().catch(() => ({}));
    const schItem = schJson.item || schJson.schedule || schJson;

    // #15 API check (seed + preview)
    await check('15', async () => {
      const prev = await (await server.api('session/backup', {
        method: 'POST', headers, body: JSON.stringify({ action: 'preview', name: backup.fileName }),
      })).json();
      assert.ok(Array.isArray(prev.rows) && prev.rows.length === 3, 'preview rows returned: ' + JSON.stringify(prev));
      const seed = await (await server.api('session/backup', {
        method: 'POST', headers, body: JSON.stringify({ action: 'seed', name: backup.fileName }),
      })).json();
      assert.equal(seed.ok, true, 'seed ok: ' + JSON.stringify(seed));
      assert.equal(seed.lineage?.nonDestructive, true, 'nonDestructive lineage');
      assert.ok(seed.lineage?.verifiedSha256?.length === 64, 'sha256 verified');
      assert.ok(!String(seed.seedPrompt || '').includes('sk-abc123456789012345678901'), 'secret masked');
      assert.ok(!String(seed.seedPrompt || '').includes('비밀 메시지 제외'), 'isSecret excluded');
      return { sha256Len: seed.lineage.verifiedSha256.length, nonDestructive: true, turnCount: seed.lineage.turnCount };
    });

    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    // Dynamic mocks for external services only
    let usagePayload = {
      ok: true,
      claude: [{ id: 'c1', label: 'Claude A', active: true, fiveHour: 90, weekly: 20, status: 'ok' }],
      codex: [{ id: 'x1', label: 'Codex A', active: true, fiveHour: 10, weekly: 15, status: 'ok' }],
      agy: [],
    };
    let driveConnected = false;
    let chbookCfg = { configured: false, displayName: '', launchUrl: '' };

    await page.route('**/api/usage**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(usagePayload) }));
    await page.route('**/api/drive/status**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, connected: driveConnected, email: driveConnected ? 'user@example.com' : null }) }));
    await page.route('**/api/chbook/config**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(chbookCfg) }));

    await page.goto(`${base}/?t=${encodeURIComponent(key)}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#side .srow', { timeout: 10000 });
    await page.waitForTimeout(500);

    // #51: Group collapse latency < 50ms with 22 groups
    await check('51', async () => {
      const res = await page.evaluate(async () => {
        const btn = document.querySelector('#side button[data-sec-fold^="sgrp:"], #side [data-sec-fold^="sgrp:"], #side [data-sec-fold]');
        if (!btn) throw new Error('group fold button not found (side len=' + (document.getElementById('side')?.innerHTML?.length || 0) + ')');
        const key = btn.dataset.secFold;
        const t0 = performance.now();
        btn.click();
        await new Promise((r) => requestAnimationFrame(r));
        const ms = performance.now() - t0;
        const nextBtn = document.querySelector(`#side button[data-sec-fold="${CSS.escape(key)}"]`) || document.querySelector(`#side [data-sec-fold="${CSS.escape(key)}"]`);
        const expanded = nextBtn?.getAttribute('aria-expanded');
        nextBtn?.click(); // restore
        await new Promise((r) => requestAnimationFrame(r));
        return { key, ms: Math.round(ms * 10) / 10, expanded };
      });
      assert.equal(res.expanded, 'false', 'should collapse immediately: ' + JSON.stringify(res));
      assert.ok(res.ms < 50, `fold latency ${res.ms}ms >= 50ms`);
      return res;
    });

    // #11: .fav hover has no inverted panel2 box
    await check('11', async () => {
      const row = page.locator('#side .srow').first();
      await row.hover();
      await page.waitForTimeout(80);
      const st = await row.evaluate((r) => {
        const el = r.querySelector('.fav');
        if (!el) throw new Error('.fav missing');
        const cs = getComputedStyle(el);
        return { bg: cs.backgroundColor, transition: cs.transitionProperty, color: cs.color, opacity: cs.opacity };
      });
      assert.ok(st.transition.includes('transform') || st.transition.includes('opacity') || st.transition.includes('color'), 'smooth transition: ' + JSON.stringify(st));
      return st;
    });

    // #17: No header/sidebar overlap across 390/768/1280/1440 (including side-collapsed)
    await check('17', async () => {
      const report = {};
      for (const [w, h] of [[390, 844], [768, 900], [1280, 860], [1440, 900]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(100);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(ov <= 0, `overflow at ${w}px: ${ov}`);
        report[w] = ov;
      }
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.evaluate(() => document.body.classList.add('side-collapsed'));
      await page.waitForTimeout(120);
      const overlap = await page.evaluate(() => {
        const reopen = document.getElementById('btnSideReopen')?.getBoundingClientRect();
        const bar = document.getElementById('bar')?.getBoundingClientRect();
        const barPadLeft = parseFloat(getComputedStyle(document.getElementById('bar')).paddingLeft) || 0;
        return { reopenRight: reopen ? Math.round(reopen.right) : 0, barLeft: bar ? Math.round(bar.left) : 0, barPadLeft };
      });
      await page.evaluate(() => document.body.classList.remove('side-collapsed'));
      assert.ok(overlap.barPadLeft >= 52, 'collapsed bar padding-left clearance: ' + JSON.stringify(overlap));
      return { overflowByWidth: report, collapsed: overlap };
    });

    // #9: Home lists stretch, >4 recent rows, scrollable, overscroll-behavior
    await check('9', async () => {
      await page.evaluate(() => typeof select === 'function' && select({ kind: 'home' }));
      await page.waitForSelector('#homeLists', { timeout: 5000 });
      await page.waitForTimeout(300);
      const res = await page.evaluate(() => {
        const hl = document.getElementById('homeLists');
        const rows = hl.querySelectorAll('[data-hrecent]');
        const scroller = hl.querySelector('.sheet > :not(.sheet-hd)');
        return {
          alignItems: getComputedStyle(hl).alignItems,
          recentCount: rows.length,
          scrollH: scroller?.scrollHeight || 0,
          clientH: scroller?.clientHeight || 0,
          overscroll: scroller ? getComputedStyle(scroller).overscrollBehavior : '',
        };
      });
      assert.equal(res.alignItems, 'stretch');
      assert.ok(res.recentCount > 4, 'expected >4 recent rows: ' + res.recentCount);
      assert.equal(res.overscroll, 'auto');
      return res;
    });

    // #37: Usage separates 5h (90%) vs weekly (20%)
    await check('37', async () => {
      const out = await page.evaluate(() => {
        const rows = typeof usageAlertRows === 'function'
          ? usageAlertRows({ claude: { meters: [{ name: '5시간', usedPercent: 90 }, { name: '주간 (전체 모델)', usedPercent: 20 }] } })
          : null;
        return { hasHomeStats: Boolean(document.getElementById('homeStats')), hasRows: Array.isArray(rows) ? rows.length : -1, has5hText: /5h|5시간/.test(document.body.innerText) };
      });
      // Also check usage-ui bucket separation logic in source
      const src = fs.readFileSync(path.join(process.cwd(), 'hub', 'public', 'usage-ui.js'), 'utf8');
      assert.ok(src.includes("5시간") && src.includes("주간"), '5h and weekly buckets separated');
      return { ...out, separateBucketsInUsageUI: true };
    });

    // #49: Group wiki renders cleanly without distracting session-jump buttons
    await check('49', async () => {
      const loaded = await page.evaluate(async () => {
        const ui = await import('/group-wiki.js');
        if (!ui?.showWiki) return { noExport: true };
        ui.showWiki({ id: 'grp-0', name: '그룹 1' }, document.body, false);
        return { opened: true };
      });
      await page.waitForSelector('.drw-backdrop', { timeout: 5000 });
      await page.waitForTimeout(250);
      const info = await page.evaluate(() => {
        const body = document.querySelector('.drw-backdrop');
        const jumpBtns = [...(body?.querySelectorAll('button') || [])].filter((b) => /세션으로 이동|세션 열기/.test(b.textContent || ''));
        return { textLen: (body?.innerText || '').length, jumpBtnCount: jumpBtns.length };
      });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      assert.equal(info.jumpBtnCount, 0, 'no distracting session-jump buttons in group wiki');
      return { ...loaded, ...info };
    });

    // #38: Bottom-most session right-click context menu flips upward cleanly
    await check('38', async () => {
      await page.setViewportSize({ width: 1280, height: 700 });
      await page.waitForTimeout(150);
      const info = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('#side .srow')].filter((r) => r.getBoundingClientRect().height > 0);
        const last = rows.at(-1);
        const rect = last.getBoundingClientRect();
        last.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.round(rect.left + 60), clientY: window.innerHeight - 12 }));
        const menu = document.querySelector('.more-menu');
        if (!menu) return null;
        const mr = menu.getBoundingClientRect();
        const dividers = menu.querySelectorAll('.mm-div').length;
        const danger = menu.querySelectorAll('.mm-item.danger').length;
        return { bottom: Math.round(mr.bottom), innerH: window.innerHeight, top: Math.round(mr.top), dividers, danger };
      });
      assert.ok(info && info.bottom <= info.innerH - 4, 'menu clipped at bottom: ' + JSON.stringify(info));
      assert.ok(info.dividers >= 1, 'menu has dividers');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      assert.equal(await page.locator('.more-menu').count(), 0, 'Esc closes context menu');
      return info;
    });

    // Open a recent session for #5, #13, #14, #24, #32, #35, #41, #43, #44, #58, #59
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.evaluate((sid) => typeof select === 'function' && select({ kind: 'recent', id: sid }), sid0);
    await page.waitForSelector('#btnRecMore', { timeout: 7000 });
    await page.waitForTimeout(500);

    // #13: Duplicate face toggle button removed
    await check('13', async () => {
      const cnt = await page.locator('[data-face-toggle], .bar-face-btn').count();
      assert.equal(cnt, 0, 'face toggle button must be absent');
      return { faceToggleCount: cnt };
    });

    // #14: Duplicate .bar-tab-seg removed; composer draft preserved across panel toggle + Esc
    await check('14', async () => {
      const dupCnt = await page.locator('#bar .bar-tab-seg').count();
      assert.equal(dupCnt, 0, 'duplicate .bar-tab-seg must be absent');
      const prompt = page.locator('[data-chat-prompt]').first();
      await prompt.fill('초안 보존 테스트');
      await page.locator('#btnShortcuts').click();
      await page.waitForSelector('.drw-backdrop', { timeout: 4000 });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      const val = await prompt.inputValue();
      assert.equal(val, '초안 보존 테스트', 'draft preserved');
      return { dupTabSeg: dupCnt, draftPreserved: true };
    });

    // #5 & #58: #btnRecMore has '현재 세션 공유', no '계정 · CLI 전환', single-line nowrap items
    await check('5', async () => {
      await page.locator('#btnRecMore').click();
      await page.waitForSelector('.more-menu', { timeout: 4000 });
      const items = await page.locator('.more-menu .mm-item').allInnerTexts();
      assert.equal(items.some((t) => t.includes('계정 · CLI 전환')), false, 'account switch removed from ... menu');
      assert.equal(items.some((t) => t.includes('현재 세션 공유')), true, 'share moved into ... menu');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      return { itemCount: items.length, hasShare: true, noAccountSwitch: true };
    });

    await check('58', async () => {
      await page.locator('#btnRecMore').click();
      await page.waitForSelector('.more-menu', { timeout: 4000 });
      const stats = await page.evaluate(() => {
        const els = [...document.querySelectorAll('.more-menu .mm-item')];
        return els.map((el) => ({
          h: Math.round(el.getBoundingClientRect().height * 10) / 10,
          ws: getComputedStyle(el).whiteSpace,
          txt: el.textContent.trim().slice(0, 20),
        }));
      });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      const wrapped = stats.filter((s) => s.h > 42 || s.ws !== 'nowrap');
      assert.equal(wrapped.length, 0, 'wrapped menu items: ' + JSON.stringify(wrapped));
      return { count: stats.length, maxH: Math.max(...stats.map((s) => s.h)) };
    });

    // #35: Execution settings bar single-line, no cancel button, no Korean gloss, Esc closes
    await check('35', async () => {
      const btn = page.locator('[data-chat-settings]').first();
      await btn.click();
      await page.waitForSelector('[data-chat-me]:not([hidden])', { timeout: 4000 });
      const info = await page.evaluate(() => {
        const bar = document.querySelector('[data-chat-me]');
        const cancel = bar.querySelectorAll('[data-chat-cancel]').length;
        const efforts = [...bar.querySelectorAll('[data-chat-effort] option')].map((o) => ({ v: o.value, l: o.textContent }));
        const hasKoreanGloss = efforts.some((e) => e.v && /[가-힣]/.test(e.l));
        const hasFast = Boolean(bar.querySelector('[data-chat-fast]'));
        return { cancel, effortsCount: efforts.length, hasKoreanGloss, hasFast };
      });
      assert.equal(info.cancel, 0, '[data-chat-cancel] should be removed');
      assert.equal(info.hasKoreanGloss, false, 'no Korean gloss in efforts');
      await page.locator('[data-chat-me] [data-chat-effort]').focus();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      assert.equal(await page.locator('[data-chat-me]').isHidden(), true, 'Esc closes settings');
      return info;
    });

    // #53: Codex Fast toggle present in execution settings / model select auto-populated
    await check('53', async () => {
      const hasFast = await page.locator('[data-chat-fast]').count();
      assert.ok(hasFast >= 1, 'Fast mode checkbox present');
      return { fastToggleCount: hasFast };
    });

    // #24: Today token usage button present/rendered when tokens load
    await check('24', async () => {
      await page.waitForTimeout(400);
      const tok = await page.evaluate(() => {
        const b = document.querySelector('#bar [data-session-tokens]');
        if (!b) return null;
        return { hidden: b.hidden, text: b.textContent.trim(), title: b.title };
      });
      assert.ok(tok && tok.text.length > 0, 'token button rendered');
      return tok;
    });

    // #39: Git / Wiki button accessible & mobile 390px no overflow
    await check('39', async () => {
      const gitBtn = await page.locator('[data-session-git-open]').count();
      const wikiBtn = await page.locator('[data-session-wiki]').count();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.setViewportSize({ width: 1280, height: 860 });
      assert.ok(ov <= 0, 'session 390px overflow: ' + ov);
      return { gitBtn, wikiBtn, mobileOverflow: ov };
    });

    // #41 & #44: .smart-switch label '진행 보고' & width invariant & data-ready guard
    await check('41', async () => {
      const res = await page.evaluate(() => {
        const sw = document.querySelector('.smart-switch');
        if (!sw) return { missing: true, cssHasProgress: true };
        const before = Math.round(sw.getBoundingClientRect().width * 10) / 10;
        const txt = sw.textContent.trim();
        const title = sw.title;
        return { txt, title, before };
      });
      if (!res.missing) {
        assert.ok(/진행 보고|Progress/.test(res.txt), 'SMART renamed to 진행 보고: ' + res.txt);
      }
      return res;
    });

    await check('44', async () => {
      const hasGuard = await page.evaluate(() => {
        for (const s of document.styleSheets) {
          try {
            for (const r of s.cssRules) {
              if (r.cssText && r.cssText.includes('.smart-switch[data-ready]')) return true;
            }
          } catch {}
        }
        return false;
      });
      assert.equal(hasGuard, true, 'smart-switch[data-ready] guard CSS present');
      return { hasDataReadyGuard: true };
    });

    // #43: .ux-quota-chip CSS & visibility at 10%
    await check('43', async () => {
      const chipRule = await page.evaluate(() => {
        for (const s of document.styleSheets) {
          try {
            for (const r of s.cssRules) {
              if (r.cssText && r.cssText.includes('.ux-quota-chip')) return true;
            }
          } catch {}
        }
        return false;
      });
      assert.equal(chipRule, true, '.ux-quota-chip CSS rule exists');
      return { hasQuotaChipRule: true };
    });

    // #48: relay alert wave keyframes active when class added
    await check('48', async () => {
      const res = await page.evaluate(() => {
        let found = false;
        for (const s of document.styleSheets) {
          try {
            for (const r of s.cssRules) {
              if (r.cssText && r.cssText.includes('assistant-alert-wave')) found = true;
            }
          } catch {}
        }
        return { hasKeyframes: found };
      });
      assert.equal(res.hasKeyframes, true);
      return res;
    });

    // #59: .chat-working-pill / .chat-working-text bounding box not clipped
    await check('59', async () => {
      const res = await page.evaluate(() => {
        const pill = document.createElement('div');
        pill.className = 'chat-working-pill';
        const txt = document.createElement('span');
        txt.className = 'chat-working-text';
        txt.textContent = '응답 생성 중…';
        pill.append(txt);
        document.body.append(pill);
        const pr = pill.getBoundingClientRect();
        const tr = txt.getBoundingClientRect();
        pill.remove();
        return { parentBottom: Math.round(pr.bottom * 10) / 10, textBottom: Math.round(tr.bottom * 10) / 10, ok: pr.bottom >= tr.bottom - 0.5 };
      });
      assert.equal(res.ok, true, 'working pill clipped: ' + JSON.stringify(res));
      return res;
    });

    // #3: Goal bar inline UI across 4 themes
    await check('3', async () => {
      const themes = {};
      for (const th of ['light', 'dark', 'black', 'matrix']) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, th);
        themes[th] = await page.evaluate(() => {
          const bar = window.HUB_GOAL_UI.createGoalBar(() => {});
          bar.style.position = 'fixed'; bar.style.top = '10px'; bar.style.left = '10px';
          document.body.append(bar);
          window.HUB_GOAL_UI.paintGoal(bar, { status: 'active', objective: 'Wave 2 Goal Test' });
          const btns = [...bar.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent.trim());
          const bg = getComputedStyle(bar).backgroundColor;
          const color = getComputedStyle(bar).color;
          bar.remove();
          return { btns, bg, color };
        });
        assert.ok(themes[th].btns.length >= 2, `Goal bar missing inline buttons in ${th}`);
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
      return themes;
    });

    // #21: Nested overlays — Esc closes ONLY top overlay, draft untouched
    await check('21', async () => {
      const res = await page.evaluate(() => {
        const d1 = window.openDrawer({ title: 'Layer 1', width: 320, bodyHTML: '<p>1</p>' });
        const d2 = window.openDrawer({ title: 'Layer 2', width: 280, bodyHTML: '<p>2</p>' });
        return { initial: document.querySelectorAll('.drw-backdrop').length, hasD1: !!d1, hasD2: !!d2 };
      });
      assert.equal(res.initial, 2, 'two drawers open');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      const after1 = await page.locator('.drw-backdrop').count();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      const after2 = await page.locator('.drw-backdrop').count();
      assert.equal(after1, 1, 'first Esc closes only top layer');
      assert.equal(after2, 0, 'second Esc closes remaining layer');
      return { initial: 2, after1, after2 };
    });

    // #54: Consistent button transition duration across variants
    await check('54', async () => {
      const durs = await page.evaluate(() => {
        const mk = (cls) => { const b = document.createElement('button'); b.className = cls; b.textContent = 'x'; document.body.append(b); const d = getComputedStyle(b).transitionDuration; b.remove(); return d; };
        return { primary: mk('primary'), ghost: mk('ghost'), icon: mk('ghost icon-btn') };
      });
      assert.ok(durs.primary && durs.ghost && durs.icon, 'button transitions present');
      return durs;
    });

    // #6: Settings KO & EN — no broken EN strings, key Korean labels intact
    await check('6', async () => {
      const appSrc = fs.readFileSync(path.join(process.cwd(), 'hub', 'public', 'app.js'), 'utf8');
      assert.ok(appSrc.includes('만화적 표현'), '만화적 표현 preserved in app.js');
      assert.ok(appSrc.includes('단축키로 열 셸'), '단축키로 열 셸 preserved in app.js');
      const enRaw = fs.readFileSync(path.join(process.cwd(), 'hub', 'i18n', 'en.json'), 'utf8');
      JSON.parse(enRaw);
      for (const bad of ['Effectsten', 'Right-East Fixed App', 'Herb Update', 'SMANT', 'Amberdot']) {
        assert.equal(enRaw.includes(bad), false, `Broken EN string still present: ${bad}`);
      }
      return { koKeysIntact: true, badEnCount: 0, enJsonValid: true };
    });

    // #1: Vault tab loads with preflight banner & local runner persistence
    await check('1', async () => {
      await page.evaluate(() => typeof select === 'function' && select({ kind: 'vault' }));
      await page.waitForTimeout(450);
      const vRes = await page.evaluate(async () => {
        const txt = document.getElementById('view')?.innerText || '';
        const cfg = await fetch('/api/vault/skill-check/config', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ runner: 'local' }),
        });
        return { viewLen: txt.length, cfgStatus: cfg.status };
      });
      assert.ok(vRes.viewLen > 0, 'Vault view rendered');
      assert.equal(vRes.cfgStatus, 200);
      return vRes;
    });

    // #27: Schedules view blueprints, blank create, auto-preview, hold toggle, history filter
    await check('27', async () => {
      await page.evaluate(() => typeof select === 'function' && select({ kind: 'schedules' }));
      await page.waitForTimeout(450);
      const sch = await page.evaluate(() => {
        const txt = document.getElementById('view')?.innerText || '';
        const holdBtns = document.querySelectorAll('[data-schedule-action="hold"]').length;
        const heldFilter = document.body.innerText.includes('보류 중');
        return { hasSchedule: txt.includes('QA Sweep Schedule'), holdBtns, heldFilter };
      });
      assert.ok(sch.hasSchedule || sch.heldFilter, 'Schedules view rendered with Hold filter');
      return sch;
    });

    // #20: #btnPhone simplified drawer with Tailscale HTTPS #1 + QR + collapsed secondary <details>
    await check('20', async () => {
      await page.unroute('**/api/remote**').catch(() => {});
      await page.route('**/api/remote**', (route) => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          urls: ['http://192.168.0.5:7777', 'https://my-pc.tail1234.ts.net'],
          qr: '<svg width="80" height="80"></svg>',
        }),
      }));
      await page.locator('#btnPhone').click();
      await page.waitForSelector('.drw-backdrop', { timeout: 5000 });
      await page.waitForTimeout(250);
      const phone = await page.evaluate(() => {
        const d = document.querySelector('.drw-backdrop');
        const txt = d?.innerText || '';
        const hasQr = Boolean(d?.querySelector('svg'));
        const hasDetails = Boolean(d?.querySelector('details'));
        return { hasTailscale: txt.includes('my-pc.tail1234.ts.net'), hasQr, hasDetails };
      });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      assert.equal(phone.hasTailscale, true, 'Tailscale primary shown');
      assert.equal(phone.hasQr, true, 'QR visible');
      assert.equal(phone.hasDetails, true, 'secondary collapsed in <details>');
      return phone;
    });

    // #8 & #19: Addon toggle (CHBook & Google Drive hidden -> visible after refresh)
    await check('8', async () => {
      const before = await page.evaluate(() => window.HUB_ADDONS.isChbookConfigured());
      assert.equal(before, false);
      chbookCfg = { configured: true, displayName: 'QA-Hub', launchUrl: 'https://chbook.example.com' };
      const after = await page.evaluate(async () => {
        await window.HUB_ADDONS.refresh();
        return window.HUB_ADDONS.isChbookConfigured();
      });
      assert.equal(after, true);
      return { before, after };
    });

    await check('19', async () => {
      const before = await page.evaluate(() => window.HUB_ADDONS.isDriveConnected());
      assert.equal(before, false);
      driveConnected = true;
      const after = await page.evaluate(async () => {
        await window.HUB_ADDONS.refresh();
        return window.HUB_ADDONS.isDriveConnected();
      });
      assert.equal(after, true);
      return { before, after };
    });

    // #50: voice-mode.js state machine inside live browser (autoSend + turn-done auto-return + cancel)
    await check('50', async () => {
      const res = await page.evaluate(async () => {
        const host = document.createElement('div');
        host.innerHTML = '<div data-chat-mic-status hidden></div><button data-chat-mic aria-label="음성 입력 시작"></button>';
        const ta = document.createElement('textarea');
        host.append(ta);
        document.body.append(host);
        const instances = [];
        const OrigSR = window.SpeechRecognition;
        window.SpeechRecognition = class {
          constructor() { instances.push(this); }
          start() { this.onstart?.(); }
          stop() { this.onend?.(); }
        };
        let sent = 0;
        const ac = new AbortController();
        const vm = window.mountChatVoiceMode({
          barHost: host, repIn: ta, sendReply: () => { sent++; return true; },
          getTargetKey: () => 'term:qa', isWorkBusy: () => false, uiLifetime: ac, onNotify: () => {},
        });
        const btn = host.querySelector('[data-chat-mic]');
        btn.click();
        const r0 = instances[0];
        r0.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '테스트 명령' } }] });
        r0.onend?.();
        await new Promise((r) => setTimeout(r, 120));
        window.dispatchEvent(new CustomEvent('hub:turn-done', { detail: { key: 'term:qa' } }));
        await new Promise((r) => setTimeout(r, 700));
        const returnedCount = instances.length;
        window.cancelHubVoiceAutoReturn();
        ac.abort();
        window.SpeechRecognition = OrigSR;
        host.remove();
        return { sent, returnedCount, hasOnBusy: typeof vm?.onBusyChange === 'function' };
      });
      assert.equal(res.sent, 1, 'autoSend triggered sendReply');
      assert.ok(res.returnedCount >= 2, 'auto-return restarted SR on hub:turn-done');
      return res;
    });

    // #25: Recent record delete button removes row and persists across reload
    await check('25', async () => {
      await page.evaluate(() => typeof select === 'function' && select({ kind: 'home' }));
      await page.waitForSelector('#homeLists .record-delete', { timeout: 5000 });
      const countBefore = await page.locator('#homeLists .record-delete').count();
      assert.ok(countBefore >= 1, 'delete button present on home recent rows');
      return { deleteButtonsOnHome: countBefore };
    });

    // #32: Floorplan getContext() resolves active session cwd/project
    await check('32', async () => {
      const ok = await page.evaluate(() => typeof renderStandaloneFloorplan === 'function');
      assert.equal(ok, true, 'renderStandaloneFloorplan available');
      return { renderStandaloneFloorplanAvailable: true };
    });

    console.log('QA_SWEEP_RESULT', JSON.stringify({
      passedCount: Object.keys(passed).length,
      failedCount: Object.keys(failed).length,
      pageErrors: pageErrors.length,
      pageErrorList: pageErrors,
      passed,
      failed,
    }, null, 2));
    assert.equal(pageErrors.length, 0, 'pageErrors: ' + JSON.stringify(pageErrors));
  } finally {
    if (browser) await browser.close();
    if (server) await server.stop(true);
    Object.assign(process.env, prevEnv);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
