'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { root, run, python } = require('./runtime');
const { gpus } = require('./devices');
const { runGpu, retryResult } = require('./remote');

const cache = path.join(root, 'jobs');
const worker = path.join(__dirname, 'worker.py');
const jobs = new Map();
const lifetime = 60 * 60 * 1000;
let busy = false;

async function restoreTransfer(id, dir) {
  try {
    const data = JSON.parse(await fs.readFile(path.join(dir, 'transfer.json'), 'utf8'));
    if (!/^g\d+-[a-f0-9]{4}$/.test(data.ticket) || !Number.isFinite(data.expires)) return null;
    const job = { id, dir, location: data.location, stage: 'receiveFailed',
      transfer: { ticket: data.ticket, expires: data.expires, dir: path.join(dir, `ccd-image-depth-${id}`) } };
    jobs.set(id, job);
    return job;
  } catch { return null; }
}

async function restoreJob(id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const existing = jobs.get(id);
  if (existing) return existing;
  const dir = path.join(cache, id);
  try {
    const done = JSON.parse(await fs.readFile(path.join(dir, 'done.json'), 'utf8'));
    const st = await fs.stat(path.join(dir, 'done.json'));
    const job = { id, dir, stage: 'done', time: st.mtimeMs, ...done };
    jobs.set(id, job);
    return job;
  } catch {}
  return restoreTransfer(id, dir);
}

async function latestJob() {
  let best = null;
  for (const job of jobs.values()) {
    if (['done', 'receiveFailed'].includes(job.stage) && (!best || (job.time || 0) > (best.time || 0))) best = job;
  }
  for (const name of await fs.readdir(cache).catch(() => [])) {
    const job = await restoreJob(name);
    if (job && ['done', 'receiveFailed'].includes(job.stage) && (!best || (job.time || 0) > (best.time || 0))) best = job;
  }
  return best;
}

async function sweep() {
  const cutoff = Date.now() - lifetime;
  for (const name of await fs.readdir(cache).catch(() => [])) {
    if (!/^[0-9a-f-]{36}$/.test(name)) continue;
    const directory = path.join(cache, name);
    const job = jobs.get(name) || await restoreTransfer(name, directory);
    if (job?.exporting || (job && !['done', 'error', 'receiveFailed'].includes(job.stage))) continue;
    const time = job?.time || (await fs.stat(directory).catch(() => null))?.mtimeMs;
    if (job?.transfer ? job.transfer.expires <= Date.now() : time && time < cutoff) {
      jobs.delete(name);
      await fs.rm(directory, { recursive: true, force: true }).catch(() => {});
    }
  }
}

async function work(job, device, depthModel = 'depth-anything-v2', pipeline = 'ai') {
  let fallback = null;
  let stageStart = job.startedAt || Date.now();
  let curStage = job.stage || 'runtime';
  job.timings = job.timings || {};
  function markStage(next) {
    if (!next || next === curStage) return;
    const now = Date.now();
    job.timings[curStage] = (job.timings[curStage] || 0) + Math.max(0, now - stageStart);
    stageStart = now;
    curStage = next;
    job.stage = next;
  }
  function progress(line) {
    const stage = /^stage (runtime|queue|models|gpu|cpu)$/.exec(line)?.[1] ||
      (line.startsWith('[gpu] fetch ') ? 'receive' :
        /^\[gpu\] (sync .* → |staging )/.test(line) ? 'transfer' : null);
    if (stage) markStage(stage);
  }
  if (pipeline === 'inspection') {
    markStage('cpu');
    const executable = await python('cpu');
    await run(executable, [worker, job.dir, 'inspection'], progress);
  } else {
    const isPro2 = depthModel.startsWith('depth-pro-2');
    if (isPro2 && device === 'cpu') {
      throw new Error('Apple Depth Pro 2는 GPU에서만 실행할 수 있습니다.');
    }
    if (device !== 'cpu') {
      try {
        const gpu = (await gpus()).find(gpu => gpu.key === device);
        if (!gpu) throw new Error('선택한 GPU를 사용할 수 없습니다.');
        await runGpu(job, gpu, progress);
        await fs.access(path.join(job.dir, 'done.json'));
        job.location = gpu.location;
      } catch (error) {
        if (job.transfer) {
          job.location = (await gpus()).find(gpu => gpu.key === device)?.location;
          const { ticket, expires } = job.transfer;
          await fs.writeFile(path.join(job.dir, 'transfer.json'), JSON.stringify({ ticket, expires, location: job.location }))
            .catch(error => console.error(error.message));
          job.stage = 'receiveFailed';
          return;
        }
        if (isPro2) throw error;
        console.warn('GPU fallback:', error.message);
        fallback = '선택한 GPU로 처리하지 못해 CPU로 전환했습니다.';
      }
    }
    if (device === 'cpu' || fallback) {
      job.fallback = fallback;
      markStage('runtime');
      const executable = await python('cpu');
      await run(executable, [worker, job.dir, 'cpu'], progress);
    }
  }
  Object.assign(job, JSON.parse(await fs.readFile(path.join(job.dir, 'done.json'), 'utf8')));
  const endNow = Date.now();
  job.timings[curStage] = (job.timings[curStage] || 0) + Math.max(0, endNow - stageStart);
  job.elapsedMs = endNow - (job.startedAt || job.time || endNow);
  try {
    const donePath = path.join(job.dir, 'done.json');
    const doneData = JSON.parse(await fs.readFile(donePath, 'utf8'));
    doneData.elapsedMs = job.elapsedMs;
    doneData.timings = job.timings;
    await fs.writeFile(donePath, JSON.stringify(doneData), 'utf8');
  } catch {}
  job.stage = 'done';
}

async function create(image, device, depthModel = 'depth-anything-v2', fromJobId = '', pipeline = 'ai') {
  if (busy) return null;
  busy = true;
  const id = randomUUID();
  const now = Date.now();
  const job = { id, dir: path.join(cache, id), stage: 'runtime', depthModel, pipeline, time: now, startedAt: now };
  try {
    await fs.mkdir(job.dir, { recursive: true });
    if (fromJobId) {
      if (!/^[0-9a-f-]{36}$/.test(fromJobId)) throw new Error('잘못된 원본 작업 ID입니다.');
      await fs.copyFile(path.join(cache, fromJobId, 'source.png'), path.join(job.dir, 'upload'));
    } else {
      await fs.writeFile(path.join(job.dir, 'upload'), image);
    }
    await fs.writeFile(path.join(job.dir, 'model.txt'), depthModel);
  } catch (error) { busy = false; throw error; }
  jobs.set(id, job);
  void work(job, device, depthModel, pipeline).catch(error => {
    job.stage = 'error';
    job.error = error.message.startsWith('Python') || depthModel.startsWith('depth-pro-2') ? error.message :
      '이미지를 처리할 수 없습니다. 1,600만 픽셀 이하의 PNG, JPEG 또는 WebP 파일과 모델 다운로드 연결을 확인하세요.';
    console.error(error.message);
  }).finally(async () => {
    job.time = Date.now();
    busy = false;
    await fs.unlink(path.join(job.dir, 'upload')).catch(() => {});
  });
  return job;
}

async function retry(job) {
  if (job.stage !== 'receiveFailed' || !job.transfer || job.transfer.expires <= Date.now()) return false;
  job.stage = 'receive';
  try {
    await retryResult(job);
    Object.assign(job, JSON.parse(await fs.readFile(path.join(job.dir, 'done.json'), 'utf8')));
    await fs.unlink(path.join(job.dir, 'transfer.json')).catch(() => {});
    delete job.transfer;
    job.stage = 'done';
    job.time = Date.now();
  } catch (error) {
    job.stage = 'receiveFailed';
    console.error(error.message);
  }
  return true;
}

async function zip(job, assignments) {
  if (job.exporting) return null;
  job.exporting = true;
  try {
    await fs.writeFile(path.join(job.dir, 'assignments.json'), JSON.stringify(assignments));
    const executable = await python('cpu');
    await run(executable, [worker, job.dir, 'export']);
    return await fs.readFile(path.join(job.dir, 'layers.zip'));
  } finally {
    await fs.unlink(path.join(job.dir, 'layers.zip')).catch(() => {});
    job.exporting = false;
  }
}

setInterval(() => { void sweep(); }, 15 * 60 * 1000).unref();
void sweep();
module.exports = { jobs, create, retry, zip, active: () => busy || [...jobs.values()].some(job => job.exporting || job.stage === 'receive'), restoreJob, latestJob };
