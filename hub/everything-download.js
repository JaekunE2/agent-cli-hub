'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

const VERSION = '1.1.1.40';
const builds = {
  x64: ['x64', 'a4e0f429c03f7b768cf777ad25a55c10c1b82ff06d5cae4ac52925b7b19b16ec'],
  ia32: ['x86', '2679625be012480b521bb64bf1f0a09cdbdc4a1ec676688e1699c5864d85c46a'],
  arm64: ['ARM64', '04e8c0de3422ac664d02ee829119e518cd26976ea18f35d96dea3e8195a47e5b'],
};

function everythingDownload(dataDir) {
  const build = process.platform === 'win32' && builds[process.arch];
  const dir = path.join(dataDir, 'tools', `es-${VERSION}-${process.arch}`);
  let pending;
  async function download() {
    if (!build) throw new Error('Automatic ES download is unavailable on this platform.');
    const [arch, digest] = build;
    const response = await fetch(`https://www.voidtools.com/ES-${VERSION}.${arch}.zip`, {
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    const max = 512 * 1024;
    if (!response.ok || !response.body) throw new Error('Could not download the official ES package.');
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > max) throw new Error('The ES package exceeds the download limit.');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('The ES package failed integrity verification.');
    await fs.mkdir(dir, { recursive: true });
    const stage = await fs.mkdtemp(path.join(dir, 'download-'));
    const zip = path.join(stage, 'es.zip');
    const extracted = path.join(stage, 'es.exe');
    const executable = path.join(dir, 'es.exe');
    try {
      await fs.writeFile(zip, bytes);
      const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
      await run(tar, ['-xf', zip, '-C', stage, 'es.exe'], { windowsHide: true, timeout: 10000 });
      await fs.rename(extracted, executable);
      return executable;
    } finally {
      await fs.unlink(zip).catch(() => {});
      await fs.unlink(extracted).catch(() => {});
      await fs.rmdir(stage).catch(() => {});
    }
  }
  return {
    dir, available: !!build,
    fetch: () => pending ||= download().finally(() => { pending = null; }),
  };
}

module.exports = { everythingDownload };
