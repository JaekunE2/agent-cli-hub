'use strict';
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const {
  root,
  localNodeDir,
  localPkgDir,
  dockerRepoDir,
  execMode,
  resolveNodeBin,
  resolveOpenClawBin,
  checkEnvironment,
} = require('./runtime');

const execFileAsync = promisify(execFile);

function runStream(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd || process.cwd(),
      env: opts.env || process.env,
      shell: opts.shell || false,
      windowsHide: true,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} 실패 (exit ${code})`));
    });
  });
}

async function ensureNode2416() {
  const current = await resolveNodeBin();
  if (current.compatible) {
    console.log(`[openclaw:install] Node ${current.version} 확인됨 (${current.bin})`);
    return current.bin;
  }
  if (process.platform !== 'win32') {
    throw new Error('Node.js 24.16.0 이상이 필요합니다. OPENCLAW_NODE_BIN을 지정하거나 Node를 업그레이드하세요.');
  }

  console.log('[openclaw:install] OpenClaw 요구사항(Node >= 24.16.0)을 위해 로컬 포터블 Node를 준비합니다...');
  const indexRes = await fetch('https://nodejs.org/dist/index.json', { signal: AbortSignal.timeout(15000) });
  if (!indexRes.ok) throw new Error(`Node 버전 목록 조회 실패 (${indexRes.status})`);
  const versions = await indexRes.json();
  const target = versions.find((v) => {
    const m = String(v.version || '').match(/^v24\.(\d+)\./);
    return m && Number(m[1]) >= 16;
  });
  if (!target) throw new Error('Node 24.16+ 릴리스를 찾지 못했습니다.');

  const arch = process.arch === 'arm64' ? 'win-arm64' : 'win-x64';
  const baseName = `node-${target.version}-${arch}`;
  const zipUrl = `https://nodejs.org/dist/${target.version}/${baseName}.zip`;
  const zipPath = path.join(root, `${baseName}.zip`);
  const extractDir = path.join(root, 'node-extract');

  fs.mkdirSync(root, { recursive: true });
  console.log(`[openclaw:install] 다운로드 중: ${zipUrl}`);
  const zipRes = await fetch(zipUrl, { signal: AbortSignal.timeout(120000) });
  if (!zipRes.ok) throw new Error(`Node 다운로드 실패 (${zipRes.status})`);
  fs.writeFileSync(zipPath, Buffer.from(await zipRes.arrayBuffer()));

  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.rmSync(localNodeDir, { recursive: true, force: true });
  await execFileAsync(
    'powershell',
    ['-NoProfile', '-Command', `Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force`],
    { windowsHide: true, timeout: 60000 }
  );
  fs.renameSync(path.join(extractDir, baseName), localNodeDir);
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.rmSync(zipPath, { force: true });

  const exe = path.join(localNodeDir, 'node.exe');
  console.log(`[openclaw:install] 로컬 Node 준비 완료: ${exe} (${target.version})`);
  return exe;
}

async function ensureLocalOpenClaw() {
  const nodeBin = await ensureNode2416();
  const existing = await resolveOpenClawBin(nodeBin);
  if (existing.found && !process.argv.includes('--reinstall')) {
    console.log(`[openclaw:install] 기존 OpenClaw 감지됨 (${existing.source}): ${existing.entry || existing.bin}`);
    return;
  }

  fs.mkdirSync(localPkgDir, { recursive: true });
  console.log(`[openclaw:install] openclaw 설치 중 -> ${localPkgDir}`);
  const npmCli = process.platform === 'win32'
    ? path.join(path.dirname(nodeBin), 'node_modules', 'npm', 'bin', 'npm-cli.js')
    : null;
  const nodeDir = path.dirname(nodeBin);
  const installEnv = {
    ...process.env,
    PATH: `${nodeDir}${path.delimiter}${process.env.PATH || ''}`,
  };
  if (npmCli && fs.existsSync(npmCli)) {
    await runStream(nodeBin, [npmCli, 'install', '--prefix', localPkgDir, '--no-save', 'openclaw@latest'], {
      cwd: root,
      env: installEnv,
    });
  } else {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    await runStream(npmCmd, ['install', '--prefix', localPkgDir, '--no-save', 'openclaw@latest'], {
      cwd: root,
      env: installEnv,
      shell: process.platform === 'win32',
    });
  }
}

async function ensureDockerOpenClaw() {
  if (!fs.existsSync(path.join(dockerRepoDir, 'docker-compose.yml'))) {
    fs.mkdirSync(path.dirname(dockerRepoDir), { recursive: true });
    console.log(`[openclaw:install] Docker 모드용 openclaw 저장소 클론 중 -> ${dockerRepoDir}`);
    await runStream('git', ['clone', '--depth', '1', 'https://github.com/openclaw/openclaw.git', dockerRepoDir]);
  } else {
    console.log(`[openclaw:install] Docker 모드 저장소 확인됨: ${dockerRepoDir}`);
  }
}

async function main() {
  fs.mkdirSync(root, { recursive: true });
  const useDocker = process.argv.includes('--docker') || execMode === 'docker';
  if (useDocker) {
    await ensureDockerOpenClaw();
  } else {
    await ensureLocalOpenClaw();
  }

  const finalEnv = await checkEnvironment();
  console.log('[openclaw:install] 준비 완료:', JSON.stringify({
    execMode: finalEnv.execMode,
    nodeVersion: finalEnv.nodeVersion,
    openclaw: finalEnv.openclaw,
    dockerRepoReady: finalEnv.dockerRepoReady,
    readyToStart: finalEnv.readyToStart,
  }, null, 2));
}

main().catch((err) => {
  console.error('[openclaw:install] 실패:', err.message);
  process.exitCode = 1;
});
