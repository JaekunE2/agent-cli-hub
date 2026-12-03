'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { run, python, ccd, hubNode } = require('./runtime');

async function takeResult(job, dir) {
  const result = path.join(dir, 'result');
  for (const name of ['done.json', 'map.png']) await fs.access(path.join(result, name));
  for (const name of ['done.json', 'map.png']) await fs.copyFile(path.join(result, name), path.join(job.dir, name));
  for (const opt of ['edge.png', 'depth.npy']) {
    await fs.copyFile(path.join(result, opt), path.join(job.dir, opt)).catch(() => {});
  }
  await fs.rm(dir, { recursive: true, force: true });
}

async function remoteInfer(job, device, queueArgs, progress) {
  const dir = path.join(job.dir, `ccd-image-depth-${job.id}`);
  await fs.mkdir(dir);
  let retain = false, ticket;
  try {
    for (const name of ['inference.py', 'worker.py', 'models.py', 'remote_worker.py']) {
      await fs.copyFile(path.join(__dirname, name), path.join(dir, name));
    }
    await fs.copyFile(path.join(job.dir, 'upload'), path.join(dir, 'upload'));
    await fs.copyFile(path.join(job.dir, 'model.txt'), path.join(dir, 'model.txt')).catch(() => {});
    await run(await python('cpu'), [path.join(__dirname, 'worker.py'), job.dir, 'source']);
    progress('stage queue');
    const tail = [];
    await run(hubNode, [...queueArgs, '--sync', dir, '--temporary-sync', '--fetch', 'result', '--', 'python3', 'remote_worker.py'], line => {
      ticket ||= /^\[gpu\] (g\d+-[a-f0-9]{4}) granted on /.exec(line)?.[1];
      if (line && line.trim()) {
        tail.push(line.trim());
        if (tail.length > 25) tail.shift();
      }
      progress(line);
    }).catch(error => {
      const meaningful = tail.filter(l => !l.startsWith('[gpu]'));
      const detail = meaningful.slice(-6).join(' | ');
      if (detail) console.error(`[remote:${ticket || job.id}] ${detail}`);
      if (error.exitCode !== 74 && meaningful.length) {
        error.message = `원격 GPU 실행 오류: ${meaningful.slice(-2).join(' — ')}`;
      }
      throw error;
    });
    await takeResult(job, dir);
  } catch (error) {
    if (error.exitCode === 74 && ticket) {
      retain = true;
      job.transfer = { ticket, dir, expires: Date.now() + 24 * 60 * 60 * 1000 };
      await fs.unlink(path.join(dir, 'upload')).catch(() => {});
    }
    throw error;
  } finally {
    if (!retain) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function retryResult(job) {
  const { ticket, dir } = job.transfer;
  await run(hubNode, [ccd, 'gpu', 'fetch', ticket]);
  return takeResult(job, dir);
}

async function runGpu(job, device, progress) {
  const mem = job.depthModel === 'depth-pro-2' ? '6G' : '4G';
  const queue = [ccd, 'gpu', 'run', '--gpu', device.key, '--mem', mem, '--est', '5m', '--label', 'image-depth'];
  if (device.host !== 'local') return remoteInfer(job, device, queue, progress);
  job.stage = 'runtime';
  const executable = await python('gpu');
  job.stage = 'queue';
  return run(hubNode, [...queue, '--', executable, path.join(__dirname, 'worker.py'), job.dir, 'gpu'], progress);
}

module.exports = { runGpu, retryResult };
