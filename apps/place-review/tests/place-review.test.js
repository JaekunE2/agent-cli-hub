'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const APP_DIR = path.resolve(__dirname, '..');
const SCRIPT = path.join(APP_DIR, 'scripts', 'place_browser.py');

test('copied CLI resolves the package owned by its store installation', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'place-cli-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const plugin = path.join(tmp, 'local', 'plugins', 'place-review');
  fs.cpSync(path.join(APP_DIR, 'hub-plugin'), plugin, { recursive: true });
  fs.writeFileSync(path.join(plugin, '.store-app'), 'gh-test');
  fs.mkdirSync(path.join(tmp, 'data'));
  const apps = ['loc-old', 'gh-test'].map(id => ({
    id, cwd: path.join(tmp, id), storeSource: { manifestId: 'place-review' },
  }));
  fs.writeFileSync(path.join(tmp, 'data', 'apps.json'), JSON.stringify({ apps }));
  for (const { cwd, id } of apps) {
    fs.mkdirSync(path.join(cwd, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'scripts', 'place_browser.py'), `print('${id}')`);
  }
  const { stdout } = await execFileAsync(process.execPath, ['-e',
    "require('./cli')({pos:['place-review','status'], flags:{}, BASE:'http://localhost', die:console.error}).commands['place-review']()",
  ], { cwd: plugin, env: { ...process.env, HUB_DIR: tmp, PLACE_REVIEW_APP_DIR: '', PLACE_REVIEW_PYTHON: 'python' } });
  assert.equal(stdout.trim(), 'gh-test');
});

const MOCK_HTML = `<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"><title>Mock MYPlace</title></head>
<body>
  <h1>방문자 리뷰 작성</h1>
  <label>영수증 첨부 <input type="file" data-role="receipt" accept="image/*" /></label>
  <label>음식 사진 첨부 <input type="file" data-role="photo" accept="image/*" multiple /></label>
  <div id="tags">
    <button type="button" aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed')==='true'?'false':'true')">음식이 맛있어요</button>
    <button type="button" aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed')==='true'?'false':'true')">친절해요</button>
    <button type="button" aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed')==='true'?'false':'true')">매장이 청결해요</button>
  </div>
  <textarea id="reviewText" placeholder="리뷰를 작성해주세요"></textarea>
  <button type="button" id="submitBtn" onclick="submitReview()">등록하기</button>
  <div id="result"></div>
  <script>
    function submitReview() {
      const r = document.querySelector('[data-role="receipt"]').files.length;
      const p = document.querySelector('[data-role="photo"]').files.length;
      const tags = [...document.querySelectorAll('#tags button[aria-pressed="true"]')].map(b => b.textContent);
      const txt = document.getElementById('reviewText').value;
      document.getElementById('result').textContent = JSON.stringify({ r, p, tags, txt });
    }
  </script>
</body>
</html>`;

test('place_browser.py status and run-flow work end-to-end against mock MyPlace page', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'place-review-test-'));
  const receipt = path.join(tmp, 'receipt.png');
  const photo = path.join(tmp, 'food.png');
  const png1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  fs.writeFileSync(receipt, png1x1);
  fs.writeFileSync(photo, png1x1);

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(MOCK_HTML);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/my`;
  const env = { ...process.env, PLACE_REVIEW_HOME: path.join(tmp, 'home') };

  try {
    const { stdout: statusOut } = await execFileAsync('python', ['-X', 'utf8', SCRIPT, 'status'], { env, encoding: 'utf8' });
    const status = JSON.parse(statusOut);
    assert.equal(status.ok, true);
    assert.equal(status.seeded, false);

    const outShot = path.join(tmp, 'result.png');
    const { stdout: flowOut } = await execFileAsync('python', [
      '-X', 'utf8', SCRIPT, 'run-flow',
      '--url', url,
      '--receipt', receipt,
      '--photos', photo,
      '--tags', '음식이 맛있어요,친절해요',
      '--text', '음식이 깔끔하고 맛있었습니다.',
      '--submit',
      '--out', outShot,
    ], { env, encoding: 'utf8', timeout: 60000 });
    const flow = JSON.parse(flowOut);
    assert.equal(flow.ok, true);
    assert.deepEqual(flow.steps.tags.selected, ['음식이 맛있어요', '친절해요']);
    assert.equal(flow.steps.submit.clicked, '등록하기');
    assert.ok(fs.existsSync(outShot));
    assert.ok(flow.textPreview.includes('음식이 깔끔하고 맛있었습니다.'));
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
