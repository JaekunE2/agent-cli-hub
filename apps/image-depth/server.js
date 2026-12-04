'use strict';
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { root, port, controlFile } = require('./runtime');
const { deviceId, gpus } = require('./devices');
const { jobs, create, retry, zip, active, restoreJob, latestJob } = require('./jobs');
const { version } = require('./app.json');

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/style.css': ['style.css', 'text/css'],
  '/editor.js': ['editor.js', 'text/javascript'], '/canvas.js': ['canvas.js', 'text/javascript'],
  '/settings.js': ['settings.js', 'text/javascript'],
};
const settings = path.join(root, 'settings.json');
const DEPTH_MODELS = new Set(['depth-anything-v2', 'depth-pro-2-small', 'depth-pro-2']);
const control = randomUUID();
let closing = false;

function send(res, code, value, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(Buffer.isBuffer(value) ? value : JSON.stringify(value));
}

async function read(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw Object.assign(new Error('파일 또는 요청이 너무 큽니다.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function getSettings() {
  const raw = (await fs.readFile(settings, 'utf8').catch(() => '')).trim();
  if (!raw) return { device: 'cpu', depthModel: 'depth-anything-v2' };
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const device = typeof parsed.device === 'string' && deviceId.test(parsed.device) ? parsed.device : 'cpu';
      const depthModel = DEPTH_MODELS.has(parsed.depthModel) ? parsed.depthModel : 'depth-anything-v2';
      return { device: depthModel.startsWith('depth-pro-2') && device === 'cpu' ? 'cpu' : device, depthModel };
    } catch {}
  }
  return { device: deviceId.test(raw) ? raw : 'cpu', depthModel: 'depth-anything-v2' };
}

async function route(req, res) {
  if (![ `127.0.0.1:${port}`, `localhost:${port}` ].includes(req.headers.host)) {
    return send(res, 403, { error: '로컬 앱 주소를 사용하세요.' });
  }
  const url = new URL(req.url, 'http://127.0.0.1');
  const pathname = url.pathname;
  if (req.method === 'POST' && pathname === '/internal/stop' && req.headers['x-image-depth-control'] === control) {
    if (active()) return send(res, 409, { error: '이미지 작업이 끝난 뒤 중지하세요.' });
    closing = true;
    await fs.unlink(controlFile).catch(() => {});
    send(res, 200, { ok: true });
    server.close();
    return;
  }
  if (closing) return send(res, 503, { error: '앱을 중지하는 중입니다.' });
  if (req.method === 'GET') {
    const file = Object.hasOwn(files, pathname) && files[pathname];
    if (file) return send(res, 200, await fs.readFile(path.join(__dirname, 'web', file[0])), file[1]);
    if (pathname === '/health') return send(res, 200, { app: 'image-depth', version });
    if (pathname === '/api/settings') return send(res, 200, { ...(await getSettings()), gpus: await gpus() });
    if (pathname === '/api/jobs') {
      const latest = await latestJob();
      return send(res, 200, { id: latest?.id || null });
    }
  } else if (req.method !== 'POST' || req.headers['x-image-depth'] !== '1' ||
             (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) {
    return send(res, 403, { error: '허용되지 않은 요청입니다.' });
  }
  if (req.method === 'POST' && pathname === '/api/settings') {
    const { device, depthModel = 'depth-anything-v2' } = JSON.parse(await read(req, 1000));
    if (!DEPTH_MODELS.has(depthModel)) return send(res, 400, { error: '지원하지 않는 Depth 모델입니다.' });
    if (depthModel.startsWith('depth-pro-2') && device === 'cpu') {
      return send(res, 400, { error: 'Apple Depth Pro 2는 GPU에서만 실행할 수 있습니다.' });
    }
    if (typeof device !== 'string' || !deviceId.test(device) ||
        (device !== 'cpu' && !(await gpus()).some(gpu => gpu.key === device))) {
      return send(res, 400, { error: '사용할 수 없는 GPU입니다.' });
    }
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(settings, JSON.stringify({ device, depthModel }));
    return send(res, 200, { device, depthModel });
  }
  if (req.method === 'POST' && pathname === '/api/jobs') {
    const fromId = url.searchParams.get('from') || '';
    const pipeline = url.searchParams.get('pipeline') === 'inspection' ? 'inspection' : 'ai';
    const image = fromId ? null : await read(req, 12 * 1024 * 1024);
    const { device, depthModel } = await getSettings();
    if (closing) return send(res, 503, { error: '앱을 중지하는 중입니다.' });
    const job = await create(image, device, depthModel, fromId, pipeline);
    return job ? send(res, 202, { id: job.id }) : send(res, 409, { error: '다른 이미지를 처리 중입니다. 잠시 후 다시 시도하세요.' });
  }
  const match = /^\/api\/jobs\/([0-9a-f-]{36})(?:\/(map|preview|edge|alpha|export|retry))?$/.exec(pathname);
  const job = match && (jobs.get(match[1]) || await restoreJob(match[1]));
  if (!job) return send(res, 404, { error: '작업을 찾을 수 없습니다. 이미지를 다시 올려주세요.' });
  const [, , asset] = match;
  if (req.method === 'GET' && !asset) {
    const { id, stage, mode, pipeline, depthModel, location, fallback, error, size, elapsedMs, timings, inferTimings } = job;
    return send(res, 200, { id, stage, mode, pipeline, depthModel, location, fallback, error, size, elapsedMs, timings, inferTimings, retainUntil: job.transfer?.expires });
  }
  if (req.method === 'POST' && asset === 'retry') {
    if (job.stage !== 'receiveFailed' || !job.transfer || job.transfer.expires <= Date.now()) {
      return send(res, 409, { error: '회수할 원격 결과가 없습니다.' });
    }
    void retry(job);
    return send(res, 202, { ok: true });
  }
  if (job.stage !== 'done') return send(res, 409, { error: '이미지 처리 중입니다.' });
  if (req.method === 'GET' && ['preview', 'map', 'edge', 'alpha'].includes(asset)) {
    return send(res, 200, await fs.readFile(path.join(job.dir, `${asset}.png`)), 'image/png');
  }
  if (req.method === 'POST' && asset === 'export') {
    const values = JSON.parse(await read(req, 2000));
    if (closing) return send(res, 503, { error: '앱을 중지하는 중입니다.' });
    if (!values || Array.isArray(values) || typeof values !== 'object' || Object.entries(values).some(
      ([key, layer]) => !/^[1-9]\d?$/.test(key) || ![1, 2, 3].includes(layer))) {
      return send(res, 400, { error: '잘못된 레이어 지정입니다.' });
    }
    const result = await zip(job, values);
    if (!result) return send(res, 409, { error: '내보내기 작업이 진행 중입니다.' });
    res.setHeader('content-disposition', 'attachment; filename="image-layers.zip"');
    return send(res, 200, result, 'application/zip');
  }
  return send(res, 404, { error: '요청을 찾을 수 없습니다.' });
}

const server = http.createServer((req, res) => {
  route(req, res).catch(error => {
    console.error(error.message);
    if (res.headersSent) return res.destroy();
    const status = error.status || (error instanceof SyntaxError ? 400 : 500);
    send(res, status, { error: status === 413 ? error.message : '요청을 처리할 수 없습니다.' });
  });
});

async function start() {
  await fs.mkdir(root, { recursive: true });
  server.listen(port, '127.0.0.1', async () => {
    await fs.writeFile(controlFile, control, { mode: 0o600 }).catch(error => console.error(error.message));
  });
}

start().catch(error => { console.error(error.message); process.exitCode = 1; });
