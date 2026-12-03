export const $ = id => document.getElementById(id);

export async function request(url, body) {
  const response = await fetch(url, body === undefined ? {} : {
    method: 'POST', headers: { 'x-image-depth': '1' }, body,
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error || `연결 오류 (${response.status})`);
  }
  return response;
}

const panel = $('settings');
const modelSelect = $('depth-model');
const select = $('device');
const save = $('save-device');
const status = $('settings-status');
let availableGpus = [];

function syncModelDeviceRules() {
  const pro2 = modelSelect.value.startsWith('depth-pro-2');
  const cpuOpt = [...select.options].find(o => o.value === 'cpu');
  if (cpuOpt) cpuOpt.disabled = pro2;
  if (pro2 && select.value === 'cpu') {
    const firstGpu = availableGpus[0]?.key;
    if (firstGpu) select.value = firstGpu;
  }
  const missingGpu = pro2 && (!availableGpus.length || select.value === 'cpu');
  save.disabled = missingGpu;
  if (missingGpu) {
    status.textContent = 'Apple Depth Pro 2는 GPU에서만 실행할 수 있습니다. 사용 가능한 GPU가 없습니다.';
  } else if (pro2) {
    status.textContent = 'Apple Depth Pro 2는 선택한 GPU에서만 실행됩니다 (CPU 전환 없음).';
  }
}

modelSelect.onchange = () => {
  status.textContent = '';
  syncModelDeviceRules();
};

$('open-settings').onclick = async () => {
  modelSelect.disabled = select.disabled = save.disabled = true;
  status.textContent = 'Hub에 연결된 장치를 확인 중입니다.';
  panel.showModal();
  try {
    const { device, depthModel = 'depth-anything-v2', gpus } = await (await request('api/settings')).json();
    availableGpus = gpus || [];
    modelSelect.value = ['depth-pro-2', 'depth-pro-2-small'].includes(depthModel) ? depthModel : 'depth-anything-v2';
    select.replaceChildren(new Option('CPU', 'cpu'));
    const groups = new Map();
    for (const gpu of availableGpus) {
      if (!groups.has(gpu.host)) {
        const group = document.createElement('optgroup');
        group.label = gpu.location;
        groups.set(gpu.host, group);
        select.add(group);
      }
      groups.get(gpu.host).append(new Option(`GPU ${gpu.key.split(':')[1]} · ${gpu.name} (${(gpu.totalMB / 1024).toFixed(1)} GB)`, gpu.key));
    }
    select.value = availableGpus.some(gpu => gpu.key === device) ? device : 'cpu';
    status.textContent = select.value !== device ? '이전에 선택한 GPU에 연결할 수 없습니다. 장치를 다시 선택하세요.' :
      availableGpus.length ? '' : '실행 가능한 GPU가 없습니다.';
    modelSelect.disabled = select.disabled = save.disabled = false;
    syncModelDeviceRules();
  } catch (error) { status.textContent = error.message; }
};

$('settings-form').onsubmit = async event => {
  event.preventDefault();
  save.disabled = true;
  try {
    await request('api/settings', JSON.stringify({ device: select.value, depthModel: modelSelect.value }));
    panel.close();
    const choice = select.selectedOptions[0];
    const label = [choice.parentElement.label, choice.textContent].filter(Boolean).join(' · ');
    const modelLabel = modelSelect.value === 'depth-pro-2'
      ? 'Depth Pro 2 Base'
      : modelSelect.value === 'depth-pro-2-small'
        ? 'Depth Pro 2 Small'
        : 'Depth Anything V2';
    $('status').textContent = `다음 이미지 처리에 ${modelLabel} · ${label} 설정을 사용합니다.`;
  } catch (error) { status.textContent = error.message; }
  finally { save.disabled = false; }
};
$('close-settings').onclick = () => panel.close();
