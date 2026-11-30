'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { findPythonScriptExe } = require('./google-benefits');

const GFLOW_IMAGE_MODELS = [
  { id: 'nano2', label: '이미지 · Nano Banana 2.1 (기본)' },
  { id: 'nano-pro', label: '이미지 · Nano Banana Pro' },
  { id: 'nano2-lite', label: '이미지 · Nano Banana 2 Lite' },
  { id: 'imagen4', label: '이미지 · Imagen 4' },
];

const GFLOW_VIDEO_MODELS = [
  { id: 'omni-1.2-flash', label: '영상 · Omni 1.2 Flash (최대 15초)' },
  { id: 'veo-lite', label: '영상 · Veo 3.1 Lite (최대 8초)' },
  { id: 'veo-fast', label: '영상 · Veo 3.1 Fast (최대 8초)' },
  { id: 'veo-quality', label: '영상 · Veo 3.1 Quality (최대 8초)' },
  { id: 'omni-flash', label: '영상 · Omni Flash (최대 10초)' },
];

const GFLOW_ALL_MODELS = [...GFLOW_IMAGE_MODELS, ...GFLOW_VIDEO_MODELS];
const VIDEO_MODEL_IDS = new Set(GFLOW_VIDEO_MODELS.map((m) => m.id));
const IMAGE_MODEL_IDS = new Set(GFLOW_IMAGE_MODELS.map((m) => m.id));

const GFLOW_ASPECTS = [
  { id: '16:9', label: '가로 (16:9)' },
  { id: '9:16', label: '세로 (9:16)' },
  { id: '1:1', label: '정사각 (1:1 · 이미지)' },
  { id: '4:3', label: '4:3 (이미지)' },
  { id: '3:4', label: '3:4 (이미지)' },
];

function getGflowCliOptions() {
  return {
    defaultModel: 'nano2',
    models: GFLOW_ALL_MODELS,
    efforts: GFLOW_ASPECTS,
  };
}

function isVideoModel(model) {
  return VIDEO_MODEL_IDS.has(String(model || '').trim().toLowerCase());
}

function buildGflowArgs({ prompt, model = 'nano2', aspect = '16:9', profile = '', outDir, refPaths = [] }) {
  const chosenModel = String(model || 'nano2').trim().toLowerCase();
  const video = isVideoModel(chosenModel);
  const safeModel = video
    ? (VIDEO_MODEL_IDS.has(chosenModel) ? chosenModel : 'omni-1.2-flash')
    : (IMAGE_MODEL_IDS.has(chosenModel) ? chosenModel : 'nano2');
  const rawAspect = String(aspect || '16:9').trim();
  const safeAspect = video
    ? (['16:9', '9:16'].includes(rawAspect) ? rawAspect : '16:9')
    : (['16:9', '9:16', '1:1', '4:3', '3:4'].includes(rawAspect) ? rawAspect : '16:9');
  const args = video
    ? ['video', 'generate', prompt, '--model', safeModel, '--aspect', safeAspect, '--out-dir', outDir, '--json']
    : ['image', 'generate', prompt, '--model', safeModel, '--aspect', safeAspect, '--out', outDir, '--json'];
  if (profile) args.push('--profile', profile);
  const refs = (Array.isArray(refPaths) ? refPaths : []).map(ref =>
    typeof ref === 'string' ? ref.trim().replace(/^"(.*)"$/, '$1') : '');
  const initialFrame = video && safeModel === 'veo-quality';
  if (refs.length > (initialFrame ? 1 : 3)) {
    throw new Error(initialFrame ? 'Veo Quality에는 시작 이미지 한 장만 첨부할 수 있습니다.' : 'Google Flow에는 이미지를 최대 3장까지 첨부할 수 있습니다.');
  }
  for (const ref of refs) {
    if (!/\.(png|jpe?g|webp)$/i.test(ref) || !fs.statSync(ref, { throwIfNoEntry: false })?.isFile()) {
      throw new Error('첨부 이미지를 읽을 수 없습니다. PNG, JPEG 또는 WebP 파일을 다시 첨부하세요.');
    }
    args.push(initialFrame ? '--initial-frame' : '--ref', ref);
  }
  return { args, video, model: safeModel, aspect: safeAspect };
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {}
}

async function runGflowDirect({ prompt, model = 'nano2', aspect = '16:9', profile = '', refPaths = [], uploadsDir, signal } = {}) {
  const gflowCmd = findPythonScriptExe('gflow');
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const subDir = path.join('gflow', day);
  const outDir = path.join(uploadsDir || path.join(__dirname, 'uploads'), subDir);
  fs.mkdirSync(outDir, { recursive: true });
  const before = new Set(fs.readdirSync(outDir));
  const { args, video, model: safeModel, aspect: safeAspect } = buildGflowArgs({
    prompt, model, aspect, profile, outDir, refPaths,
  });

  const childEnv = { ...process.env };
  delete childEnv.NO_COLOR;
  const { code, stdout, stderr } = await new Promise((resolve, reject) => {
    const child = spawn(gflowCmd, args, { windowsHide: true, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout?.on('data', (c) => { out += String(c); });
    child.stderr?.on('data', (c) => { err += String(c); });
    const onAbort = () => {
      killTree(child.pid);
      reject(new Error('gflow 실행이 취소되었습니다.'));
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
    child.on('error', (e) => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`gflow 실행 실패: ${e.message}`));
    });
    child.on('exit', (c) => {
      signal?.removeEventListener('abort', onAbort);
      resolve({ code: c ?? 0, stdout: out, stderr: err });
    });
  });

  const created = fs.readdirSync(outDir)
    .filter((name) => !before.has(name) && /\.(png|jpe?g|webp|mp4|webm|mov)$/i.test(name))
    .map((name) => {
      const full = path.join(outDir, name);
      const isVid = /\.(mp4|webm|mov)$/i.test(name);
      return {
        name,
        path: full,
        url: `/api/gflow/media?file=${encodeURIComponent(`${day}/${name}`)}`,
        kind: isVid ? 'video' : 'image',
      };
    });

  if (code !== 0 && !created.length) {
    let cleanErr = '';
    try {
      const s = String(stdout || '');
      const i = s.indexOf('{');
      const j = s.lastIndexOf('}');
      if (i >= 0 && j > i) {
        const parsed = JSON.parse(s.slice(i, j + 1));
        const errObj = parsed?.error || parsed?.problem;
        if (errObj) {
          const detailStr = String(errObj.detail || '');
          if (/cdk-overlay-backdrop/i.test(detailStr)) {
            cleanErr = 'Flow 웹(https://flow.google.com/)의 초기 안내 팝업이 버튼을 가리고 있습니다. 브라우저에서 팝업을 한 번 닫은 뒤 다시 시도하세요 (크레딧 미차감).';
          } else {
            cleanErr = [errObj.title, errObj.detail, errObj.remediation_hint].filter(Boolean).join(' — ').slice(0, 320);
          }
        }
      }
    } catch {}
    const detail = cleanErr || (stderr || stdout || '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 260);
    throw new Error(`gflow 생성 실패${detail ? `: ${detail}` : ''}`);
  }

  const lines = [];
  const metaHeader = `**gflow (${video ? '영상' : '이미지'} · ${safeModel} · ${safeAspect})**${profile ? ` · \`${profile}\`` : ''}`;
  lines.push(metaHeader);
  if (args.includes('--initial-frame')) lines.push('입력 이미지: 시작 프레임 1장');
  else if (args.includes('--ref')) lines.push(`입력 이미지: 참조 ${refPaths.length}장`);
  if (created.length) {
    for (const f of created) {
      if (f.kind === 'image') {
        lines.push(`\n![${f.name}](${f.url})\n\n파일: \`${f.path}\``);
      } else {
        lines.push(`\n[생성된 영상 열기 (${f.name})](${f.url})\n\n파일: \`${f.path}\``);
      }
    }
  } else {
    const summary = (stdout || stderr || '생성이 완료되었습니다.').trim().slice(0, 1200);
    lines.push('\n' + summary);
  }
  return { reply: lines.join('\n'), files: created, model: safeModel, aspect: safeAspect, video, profile };
}

module.exports = {
  GFLOW_IMAGE_MODELS,
  GFLOW_VIDEO_MODELS,
  GFLOW_ALL_MODELS,
  GFLOW_ASPECTS,
  getGflowCliOptions,
  isVideoModel,
  buildGflowArgs,
  runGflowDirect,
};
