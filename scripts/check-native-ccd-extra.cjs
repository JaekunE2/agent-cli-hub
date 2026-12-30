'use strict';
const a = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);

const bin = path.resolve(process.argv[2] || 'dist/native-target/debug/ccd.exe');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ccd-extra-'));

(async () => {
  try {
    const env = {
      ...process.env,
      CCD_BASE: 'http://127.0.0.1:7777',
      CCD_TOKEN: 'test-token',
    };
    const run = async (args, extraEnv = {}) => {
      const { stdout } = await exec(bin, args, {
        cwd: root,
        env: { ...env, ...extraEnv },
        windowsHide: true,
        timeout: 9000,
      });
      return stdout.trim();
    };

    // 1. files find: skips .git and finds target file
    const gitDir = path.join(root, '.git');
    const srcDir = path.join(root, 'src');
    fs.mkdirSync(gitDir, { recursive: true });
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(gitDir, 'target-secret.txt'), 'ignored');
    fs.writeFileSync(path.join(srcDir, 'target-note.txt'), 'found');

    const filesRes = JSON.parse(await run(['files', 'find', 'target', '--cwd', root, '--json']));
    a.equal(filesRes.ok, true);
    a.ok(Array.isArray(filesRes.files));
    a.ok(filesRes.files.includes('src/target-note.txt'), `expected src/target-note.txt in ${JSON.stringify(filesRes.files)}`);
    a.ok(!filesRes.files.some((f) => f.startsWith('.git/')), '.git should be skipped');
    console.log('PASS ccd files find skips .git and finds target file');

    // 2. url --json with CCD_BASE
    const urlRes = JSON.parse(await run(['url', '--json']));
    a.equal(urlRes.url, 'http://127.0.0.1:7777');
    console.log('PASS ccd url --json returns CCD_BASE');

    // 3. harness --json
    const harnessRaw = await run(['harness', '--json']);
    const harnessRes = JSON.parse(harnessRaw);
    a.equal(typeof harnessRes, 'object');
    a.ok(harnessRes !== null);
    console.log('PASS ccd harness --json outputs valid JSON');

    // 4. --help
    const helpOut = await run(['--help']);
    a.ok(helpOut.includes('ccd '), 'expected help text');
    console.log('PASS ccd --help outputs usage');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
