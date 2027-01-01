'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/files-artifacts.js'), 'utf8');

function setup({ role = 'assistant', output = '', preview, items = [], pending = false } = {}) {
  const calls = [];
  const chatHost = {
    querySelector: () => pending,
    querySelectorAll: () => [{ classList: { contains: (name) => name === role }, output }],
  };
  const ctx = vm.createContext({
    document: { addEventListener() {} },
    location: { hostname: '127.0.0.1' },
    matchMedia: () => ({ matches: false }),
    window: { addEventListener() {}, ACH_PREVIEW: { getActiveController: () => ({ activeArtifact: (sid) => sid === 'test' && preview }) } },
    AbortSignal,
    $: (_selector, row) => ({ textContent: row.output }),
    api: async (url) => { calls.push(url); return { items }; },
  });
  vm.runInContext(source, ctx);
  const infer = async (text, sid = 'test') => Array.from(await ctx.inferChatArtifacts(text, { sid, chatHost }));
  const results = (output, request) => Array.from(ctx.chatResultArtifacts(output, request, items), item => item.path);
  return { infer, calls, results };
}

test('an open artifact supplies context to a short follow-up without looking up other files', async () => {
  const { infer, calls } = setup({ preview: { path: 'D:/output/snapshot.zip' } });
  assert.deepEqual(await infer('설명해줘'), ['D:/output/snapshot.zip']);
  assert.deepEqual(await infer('이 결과에서 뭘 알 수 있어?', 'another-session'), []);
  assert.deepEqual(await infer('서버 상태 알려줘'), []);
  assert.deepEqual(calls, []);
});
test('path answers are references, even for linked, pinned or primary files', async () => {
  for (const ext of ['exe','zip','csv','md','png','html']) {
    const name = 'hub.' + ext;
    const path = 'D:/Downloads/' + name;
    const items = [{path,name,ext,main:true,linked:true},{path:path.toLowerCase(),name,ext,source:'pinned'}];
    const {results,infer} = setup({items,output:path});
    for (const text of [path, '`'+path+'`', '파일 위치 '+path, '['+path+']('+path+')'])
      assert.deepEqual(results(text,'프로그램 경로'),[]);
    assert.deepEqual(await infer('이 파일을 분석해줘'),[]);
    assert.equal(results('[다운로드]('+path+')','').length,1);
  }
});


test('code edits and source links stay out of chat results unless pinned', async () => {
  const items = ['app.js','server.mjs','view.tsx','fix.py','style.css','export.js'].map(name=>({
    name, path:'D:/repo/'+name, kind:'file', linked:true, main:true
  }));
  items.at(-1).source='pinned';
  const {results,infer}=setup({items,output:'결과 app.js 수정'});
  const links=items.map(it=>'[변경]('+it.path+')').join(' ');
  assert.deepEqual(results('생성 결과 '+links,'app.js 수정'),['D:/repo/export.js']);
  assert.deepEqual(results('결과 app.js 수정','app.js 생성'),[]);
  assert.deepEqual(await infer('이 결과 설명해줘'),[]);
});

test('chat shows deliverables and leaves source files mentioned in the reply out of previews', async () => {
  const items = [
    { name: 'index.html', path: 'D:/repo/hub/public/index.html', ext: 'html', kind: 'html' },
    { name: 'en.json', path: 'D:/repo/hub/i18n/en.json', ext: 'json', kind: 'text' },
    { name: 'report.html', path: 'D:/repo/reports/report.html', ext: 'html', kind: 'html' },
    { name: 'stats.csv', path: 'D:/repo/reports/stats.csv', ext: 'csv', kind: 'text' },
    { name: 'stats.json', path: 'D:/repo/reports/stats.json', ext: 'json', kind: 'text' },
  ];
  const { results, infer } = setup({ items, output: 'Changed index.html and en.json.' });
  assert.deepEqual(results('Changed index.html and en.json.', '미리보기를 수정해줘'), []);
  assert.deepEqual(await infer('이 결과를 설명해줘'), []);
  assert.deepEqual(results('산출물 report.html과 stats.csv를 저장했습니다.', ''), items.slice(2, 4).map(item => item.path));
  assert.deepEqual(results('완료했습니다. stats.json', 'stats.json으로 내보내 주세요.'), [items[4].path]);
  assert.deepEqual(results('변경 대상 stats.json 파일을 읽었습니다.', ''), []);
});

test('a result follow-up attaches referenced files from the last response and skips ambiguous names', async () => {
  const items = [
    { name: 'raw.bin', path: 'D:/output/raw.bin' },
    { name: 'stats.json', path: 'D:/output/stats.json' },
    { name: 'stats.json', path: 'D:/backup/stats.json' },
  ];
  const exact = setup({ items, output: '생성 결과는 D:\\output\\raw.bin 입니다.' });
  assert.deepEqual(await exact.infer('이 파일을 분석해줘'), ['D:/output/raw.bin']);
  assert.deepEqual(exact.calls, ['/api/artifacts?session=test']);
  const byName = setup({ items, output: '생성 결과는 raw.bin과 stats.json입니다.' });
  assert.deepEqual(await byName.infer('이거 뭐야?'), ['D:/output/raw.bin']);
  assert.deepEqual(await setup({ items, output: 'raw.bin', pending: true }).infer('이 결과 설명해줘'), []);
  assert.deepEqual(await setup({ items, output: 'raw.bin', role: 'user' }).infer('이 결과 설명해줘'), []);
});

test('Markdown links open read-only content and session snapshots open the original conversation', async () => {
  const outside = 'D:\\shared\\meeting notes.md';
  const inside = 'D:\\project\\notes.md';
  const ref = 'session-ref-' + 'a'.repeat(24) + '.md';
  const calls = [];
  const controls = {
    '[data-markdown-body]': { querySelectorAll: () => [] }, '[role="dialog"]': { setAttribute() {} },
    '.drw-head h2': {}, '[data-open-source]': {},
  };
  let click;
  const ctx = vm.createContext({
    document: { addEventListener: (type, handler) => { if (type === 'click') click = handler; } },
    location: { hostname: '127.0.0.1' },
    matchMedia: () => ({ matches: false }),
    window: {
      addEventListener() {},
      HUB_CODE: { activeWorkspaceCwd: () => 'D:\\project' },
    },
    state: { sel: { kind: 'recent', id: 's1' } }, viewGen: 1, AbortSignal,
    recentSession: id => id === 's1' && { cwd: 'D:\\project' },
    URLSearchParams, hubAuthUrl: url => url,
    $: (selector) => controls[selector],
    md: content => '<p>' + content + '</p>',
    openDrawer: () => ({ isConnected: true, close() {} }),
    select: ({ id }, tab) => calls.push(['open', id, tab]),
    api: async (url) => {
      const [endpoint, search] = url.split('?');
      const params = new URLSearchParams(search);
      calls.push(endpoint);
      if (endpoint === '/api/code/file' && params.get('path') === inside) {
        assert.equal(params.get('cwd'), 'D:\\project');
        return { content: 'Workspace note' };
      }
      if (endpoint === '/api/code/file') throw new Error('Workspace access required');
      if (endpoint === '/api/artifacts') return { items: [{ path: outside, size: 100 }] };
      if (endpoint === '/api/session/reference' && params.get('name') === ref) {
        return { sessionId: 'source-session', title: 'Source title', content: 'Saved messages' };
      }
      throw new Error('Unexpected request');
    },
    actionFetch: async url => {
      const [endpoint, search] = url.split('?');
      const params = new URLSearchParams(search);
      calls.push([endpoint, params.get('session'), params.get('path')]);
      return { ok: true, text: async () => 'External note' };
    },
  });
  vm.runInContext(source, ctx);
  ctx.attachFileInput = () => {};
  ctx.toast = () => {};
  const follow = (apath, fileUrl = '') => click({
    target: { closest: () => ({ dataset: { apath, fileUrl, aline: '12' }, closest: () => null }) },
    preventDefault() {},
  });

  await follow(inside);
  assert.equal(controls['[data-markdown-body]'].innerHTML, '<p>Workspace note</p>');
  await follow('/D:/shared/meeting%20notes.md', '1');
  assert.equal(controls['[data-markdown-body]'].innerHTML, '<p>External note</p>');
  await follow('D:\\hub\\data\\project-prompts\\' + ref);
  assert.equal(controls['.drw-head h2'].textContent, 'Source title');
  assert.equal(controls['[data-markdown-body]'].innerHTML, '<p>Saved messages</p>');
  controls['[data-open-source]'].onclick();
  await follow('D:\\shared\\unlisted.md');
  assert.deepEqual(calls, ['/api/code/file', '/api/artifacts', ['/api/artifact-file', 's1', outside],
    '/api/session/reference', ['open', 'source-session', 'chat'], '/api/artifacts']);
});
