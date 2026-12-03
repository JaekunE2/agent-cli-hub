'use strict';
const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(process.env.IMAGE_DEPTH_DATA || path.join(process.env.LOCALAPPDATA || os.homedir(), 'ccd-image-depth'));
const port = Number(process.env.IMAGE_DEPTH_PORT || 4782);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('앱 포트는 1024~65535 사이여야 합니다.');
const controlFile = path.join(root, `control-${port}.txt`);
const basePython = process.env.IMAGE_DEPTH_PYTHON || (process.platform === 'win32' ? 'python.exe' : 'python3');
const ccd = process.env.HUB_DIR && path.join(process.env.HUB_DIR, 'ccd.js');
const hubNode = process.env.HUB_NODE || process.execPath;
const versions = ['numpy==2.4.6', 'pillow==12.2.0'];

function run(file, args, onLine = () => {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: __dirname, windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1', IMAGE_DEPTH_DATA: root },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '', line = '', errorLine = '';
    child.stdout.setEncoding('utf8').on('data', chunk => {
      stdout = (stdout + chunk).slice(-4_000_000);
      const lines = (line + chunk.replaceAll('\0', '')).split(/\r?\n/);
      line = lines.pop().slice(-2000);
      lines.forEach(onLine);
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      stderr = (stderr + chunk).slice(-8000);
      const lines = (errorLine + chunk).split(/\r?\n/);
      errorLine = lines.pop().slice(-2000);
      lines.forEach(onLine);
    });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve(stdout);
      else reject(Object.assign(new Error(stderr.trim().split(/\r?\n/).filter(Boolean).at(-1) || `프로세스 종료 (${code})`), { exitCode: code }));
    });
  });
}

async function python(mode) {
  const probe = "import numpy, PIL, onnxruntime as o; assert (numpy.__version__, PIL.__version__, o.__version__) == ('2.4.6','12.2.0','1.26.0')";
  if (mode === 'cpu' && await run(basePython, ['-c', probe]).then(() => true, () => false)) return basePython;
  const env = path.join(root, `runtime-${mode}`);
  const exe = path.join(env, ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
  const check = mode === 'gpu' ? probe + "; assert 'CUDAExecutionProvider' in o.get_available_providers()" : probe;
  if (await run(exe, ['-c', check]).then(() => true, () => false)) return exe;
  await run(basePython, ['-m', 'venv', env]).catch(() => {
    throw new Error('Python 3.11 이상을 찾을 수 없습니다. Hub 앱 설정에 Python 실행 파일을 지정하세요.');
  });
  const runtime = mode === 'gpu' ? 'onnxruntime-gpu[cuda,cudnn]==1.26.0' : 'onnxruntime==1.26.0';
  await run(exe, ['-m', 'pip', '--disable-pip-version-check', 'install', '--only-binary=:all:', runtime, ...versions]);
  await run(exe, ['-c', check]);
  return exe;
}

module.exports = { root, port, controlFile, run, python, ccd, hubNode };
