import { $, request } from './settings.js';
import { prepare, previewFile, setZoom, resetZoom, getZoom, consumeDragged } from './canvas.js';

const checks = [...$('layers').querySelectorAll('input[value]')];
const onlySelected = $('only-selected');
const bgMode = $('bg-mode');
const bgColor = $('bg-color');
const object = $('object');
const move = $('move');
const viewMode = $('view-mode');
const depthControls = $('depth-controls');
const depthMin = $('depth-min');
const depthMax = $('depth-max');
const depthMinVal = $('depth-min-val');
const depthMaxVal = $('depth-max-val');
const depthReset = $('depth-reset');
const status = $('status');
const timingsEl = $('timings');
const stages = {
  runtime: '실행 환경을 준비 중입니다.',
  queue: 'GPU 대기열에서 기다리는 중입니다.',
  transfer: '원격 서버로 작업 파일을 보내는 중입니다.',
  receive: '원격 서버에서 결과를 가져오는 중입니다.',
  models: '분리 모델을 준비 중입니다.',
  cpu: 'CPU로 레이어를 분리 중입니다.',
  gpu: 'GPU로 레이어를 분리 중입니다.',
};
let editor, base, assignments = {};
let excludedDepths = [];
const retry = document.createElement('button');
retry.type = 'button';
retry.textContent = '결과 회수 재시도';
retry.hidden = true;
status.after(retry);

function currentDepthFilter() {
  const minPct = Number(depthMin.value);
  const maxPct = Number(depthMax.value);
  depthMinVal.textContent = `${minPct}%`;
  depthMaxVal.textContent = `${maxPct}%`;
  depthReset.disabled = !editor || (minPct === 0 && maxPct === 100 && excludedDepths.length === 0);
  return {
    min: Math.round(minPct * 255 / 100),
    max: Math.round(maxPct * 255 / 100),
    excluded: excludedDepths,
  };
}

function syncViewModeUI() {
  const isDepth = viewMode.value === 'depth' || viewMode.value === 'depth-overlay';
  const isSource = viewMode.value === 'source' || viewMode.value === 'depth-edge';
  depthControls.hidden = !isDepth;
  depthControls.disabled = !editor;
  $('layers').hidden = isDepth || isSource;
}

function currentBgColor() {
  if (bgMode.value === 'custom') return bgColor.value;
  return bgMode.value;
}

function draw() {
  syncViewModeUI();
  bgColor.hidden = bgMode.value !== 'custom';
  const visible = new Set(checks.filter(input => input.checked).map(input => Number(input.value)));
  editor?.draw(visible, assignments, Number(object.value), viewMode.value, currentDepthFilter(), {
    onlySelected: onlySelected.checked,
    bgColor: currentBgColor(),
  });
}

function select(id) {
  object.value = id || '';
  move.disabled = !id;
  onlySelected.disabled = !id;
  if (!id) onlySelected.checked = false;
  if (id) move.value = assignments[id] ?? editor.layers.get(id);
  draw();
}

checks.forEach(input => { input.onchange = draw; });
onlySelected.onchange = draw;
bgMode.onchange = draw;
bgColor.oninput = draw;
viewMode.onchange = draw;
depthMin.oninput = () => {
  if (Number(depthMin.value) > Number(depthMax.value)) depthMax.value = depthMin.value;
  draw();
};
depthMax.oninput = () => {
  if (Number(depthMax.value) < Number(depthMin.value)) depthMin.value = depthMax.value;
  draw();
};
depthReset.onclick = () => {
  depthMin.value = '0';
  depthMax.value = '100';
  excludedDepths = [];
  draw();
};
object.onchange = () => select(Number(object.value));
$('zoom-in').onclick = () => setZoom(getZoom() * 1.25);
$('zoom-out').onclick = () => setZoom(getZoom() / 1.25);
$('zoom-reset').onclick = () => resetZoom();
$('preview').onclick = event => {
  if (consumeDragged() || !editor) return;
  if (viewMode.value === 'depth' || viewMode.value === 'depth-overlay') {
    const d = editor.pickDepth(event);
    excludedDepths.push([Math.max(0, d - 15), Math.min(255, d + 15)]);
    draw();
    return;
  }
  select(editor.pick(event));
};
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  editor = null;
  base = null;
  assignments = {};
  excludedDepths = [];
  depthMin.value = '0';
  depthMax.value = '100';
  $('layers').disabled = true;
  object.disabled = true;
  move.disabled = true;
  $('reset').disabled = true;
  $('download').disabled = true;
  $('download-png').disabled = true;
  timingsEl.hidden = true;
  syncViewModeUI();
  try {
    await previewFile(file);
    $('placeholder').hidden = true;
    status.textContent = '이미지를 불러왔습니다. "레이어 분리"를 누르면 선택한 보기 형식으로 확인할 수 있습니다.';
  } catch {
    status.textContent = '선택한 이미지를 미리 볼 수 없습니다.';
  }
};
move.onchange = () => {
  assignments[object.value] = Number(move.value);
  $('reset').disabled = false;
  draw();
};
$('reset').onclick = () => {
  assignments = {};
  select(Number(object.value));
  $('reset').disabled = true;
};

$('upload').onsubmit = async event => {
  event.preventDefault();
  const file = $('file').files[0];
  const fromId = !file && base ? base.split('/').pop() : '';
  const inspection = !!$('inspection-edge')?.checked;
  if (!file && !fromId) { status.textContent = '이미지를 먼저 선택하세요.'; return; }
  if (file && file.size > 12 * 1024 * 1024) { status.textContent = '최대 12 MB까지 올릴 수 있습니다.'; return; }
  $('split').disabled = $('download').disabled = $('download-png').disabled = true;
  retry.hidden = true;
  timingsEl.hidden = true;
  status.textContent = file ? '이미지를 올리는 중입니다.' : '복원된 원본 이미지로 다시 분리하는 중입니다.';
  try {
    const qs = new URLSearchParams();
    if (fromId) qs.set('from', fromId);
    if (inspection) qs.set('pipeline', 'inspection');
    const q = qs.toString();
    const { id } = await (await request(q ? `api/jobs?${q}` : 'api/jobs', file || '{}')).json();
    try { localStorage.setItem('image-depth.lastJobId', id); } catch {}
    await showResult(`api/jobs/${id}`);
  } catch (error) { status.textContent = error.message; }
  finally { $('split').disabled = false; $('download').disabled = $('download-png').disabled = !base; }
};

async function showResult(target) {
    let job;
    do {
      job = await (await request(target)).json();
      if (job.stage === 'error') throw new Error(job.error);
      if (job.stage === 'receiveFailed') {
        status.textContent = `결과 회수 실패 · ${new Date(job.retainUntil).toLocaleString()}까지 보관`;
        retry.hidden = false;
        retry.onclick = async () => {
          retry.disabled = $('split').disabled = true;
          try {
            await request(`${target}/retry`, '{}');
            await showResult(target);
          } catch (error) { status.textContent = error.message; }
          finally { retry.disabled = $('split').disabled = false; $('download').disabled = !base; }
        };
        return;
      }
      if (job.stage === 'done') break;
      status.textContent = [job.fallback, stages[job.stage]].filter(Boolean).join(' ');
      await new Promise(resolve => setTimeout(resolve, 1500));
    } while (true);
    editor = await prepare(target);
    base = target;
    assignments = {};
    excludedDepths = [];
    depthMin.value = '0';
    depthMax.value = '100';
    object.replaceChildren(new Option('선택', ''), ...[...editor.layers.keys()].sort((a, b) => a - b)
      .map(id => new Option(`물체 ${id}`, id)));
    object.disabled = !editor.layers.size;
    $('reset').disabled = true;
    $('placeholder').hidden = true;
    $('layers').disabled = false;
    checks.forEach(input => { input.checked = true; });
    select(0);
    const modelLabel = job.pipeline === 'inspection'
      ? ' · 정밀 Edge (알파 매팅)'
      : job.depthModel === 'depth-pro-2'
        ? ' · Depth Pro 2 Base'
        : job.depthModel === 'depth-pro-2-small'
          ? ' · Depth Pro 2 Small'
          : '';
    status.textContent = `${job.mode.toUpperCase()}${modelLabel} · ${job.location || '이 PC'} · ${job.size.join(' × ')}${job.fallback ? ' · ' + job.fallback : ''}`;
    const fmtSec = (ms) => `${(ms / 1000).toFixed(1)}s`;
    const t = job.timings || {};
    const inf = job.inferTimings || {};
    const rows = [
      ...(Number.isFinite(job.elapsedMs) ? [['전체 소요', fmtSec(job.elapsedMs), true]] : []),
      ...(t.runtime ? [['사전 준비', fmtSec(t.runtime)]] : []),
      ...(t.queue ? [['대기열', fmtSec(t.queue)]] : []),
      ...(t.transfer ? [['파일 전송', fmtSec(t.transfer)]] : []),
      ...((inf.modelLoadMs || t.models) ? [['모델 로드', fmtSec(inf.modelLoadMs || t.models)]] : []),
      ...(inf.depthMs ? [['Depth 추정', fmtSec(inf.depthMs)]] : []),
      ...(inf.samMs ? [['물체 분리', fmtSec(inf.samMs)]] : []),
      ...(inf.refineMs ? [['경계 보정', fmtSec(inf.refineMs)]] : []),
      ...(inf.saveMs ? [['결과 저장', fmtSec(inf.saveMs)]] : []),
      ...(t.receive ? [['결과 회수', fmtSec(t.receive)]] : []),
    ];
    if (rows.length) {
      timingsEl.replaceChildren(...rows.map(([lbl, val, isTotal]) => {
        const chip = document.createElement('div');
        chip.className = `timing-chip${isTotal ? ' total' : ''}`;
        const s = document.createElement('span');
        s.textContent = lbl;
        const b = document.createElement('b');
        b.textContent = val;
        chip.append(s, b);
        return chip;
      }));
      timingsEl.hidden = false;
    } else {
      timingsEl.hidden = true;
    }
    retry.hidden = true;
}

$('download-png').onclick = async () => {
  if (!editor) return;
  $('download-png').disabled = true;
  try {
    const visible = new Set(checks.filter(input => input.checked).map(input => Number(input.value)));
    const blob = await editor.toPngBlob(visible, assignments, Number(object.value), viewMode.value, currentDepthFilter(), {
      onlySelected: onlySelected.checked,
      bgColor: currentBgColor(),
    });
    draw();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = viewMode.value === 'layers' ? 'image-edited.png' : `image-${viewMode.value}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (error) { status.textContent = error.message; }
  finally { $('download-png').disabled = !base; }
};

$('download').onclick = async () => {
  $('download').disabled = true;
  try {
    const link = document.createElement('a');
    const response = await request(`${base}/export`, JSON.stringify(assignments));
    link.href = URL.createObjectURL(await response.blob());
    link.download = 'image-layers.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (error) { status.textContent = error.message; }
  finally { $('download').disabled = false; }
};

async function restorePreviousJob() {
  let lastId = '';
  try { lastId = localStorage.getItem('image-depth.lastJobId') || ''; } catch {}
  if (!lastId) {
    try { lastId = (await (await request('api/jobs')).json())?.id || ''; } catch {}
  }
  if (!lastId) return;
  try {
    await showResult(`api/jobs/${lastId}`);
    $('download').disabled = $('download-png').disabled = !base;
  } catch {
    try {
      const fallback = (await (await request('api/jobs')).json())?.id || '';
      if (fallback && fallback !== lastId) {
        await showResult(`api/jobs/${fallback}`);
        $('download').disabled = $('download-png').disabled = !base;
      }
    } catch {}
  }
}
void restorePreviousJob();
