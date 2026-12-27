'use strict';

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { writeJsonAtomic } = require('./vault-formats');
const { sandboxProfile, shareableFolder } = require('./structured-local-sandbox');
const { sandboxProbe } = require('./structured-local-sandbox-probe');
const { windowsSandboxRuntime } = require('./structured-local-sandbox-runtime');

function createSandboxManager(baseDir, runtime = windowsSandboxRuntime()) {
  const file = path.join(baseDir, 'data', 'local-sandbox-profiles.json');
  const busy = new Map();
  let starting = false;
  const minMemoryMb = 2048;
  const maxMemoryMb = Math.max(minMemoryMb, Math.floor(os.totalmem() / 1048576));

  function read() {
    try {
      const profiles = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(profiles)) throw new Error('Invalid profile list');
      return profiles;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Error('저장된 Sandbox 설정을 읽을 수 없습니다.');
    }
  }

  function status(profile, active) {
    return busy.get(profile.id) || (!profile.vmId ? 'stopped' :
      !active ? 'unknown' : active.has(profile.vmId) ? 'running' : 'stopped');
  }

  async function snapshot() {
    const profiles = read();
    const available = runtime.available();
    let active;
    if (available) {
      try { active = await runtime.list(); } catch {}
    }
    return { available, runningWindow: active?.size === 1, hostBusy: starting || (active ? active.size > 0 : null), minMemoryMb, maxMemoryMb, profiles: profiles.map(({ vmId, ...profile }) =>
      ({ ...profile, status: status({ ...profile, vmId }, active) })) };
  }

  function details(input, chat, existing) {
    const name = typeof input.name === 'string' && input.name.trim();
    if (!name || name.length > 60) throw new Error('Sandbox 이름을 1~60자로 입력하세요.');
    if (!Number.isSafeInteger(input.memoryMb) || input.memoryMb < minMemoryMb || input.memoryMb > maxMemoryMb) {
      throw new Error('메모리는 ' + minMemoryMb + '–' + maxMemoryMb + ' MB 범위에서 지정하세요.');
    }
    if (input.folder !== undefined && typeof input.folder !== 'string') throw new Error('공유 폴더 경로를 확인하세요.');
    const requested = input.folder?.trim() || (input.share === true ? existing?.folder || chat?.cwd : '');
    const folder = requested ? shareableFolder(requested) : undefined;
    if ((requested || input.share === true) && !folder) throw new Error('읽기 전용으로 공유할 작업 폴더를 확인하세요.');
    return { name, memoryMb: input.memoryMb, folder };
  }

  const save = (id, profile) => {
    const profiles = read().filter(item => item.id !== id);
    if (profile) profiles.push(profile);
    writeJsonAtomic(file, profiles);
  };

  async function manage(input, chat) {
    const action = input?.action;
    if (action === 'connect-running') {
      const active = await runtime.list();
      if (active.size !== 1) throw new Error('열 수 있는 실행 중인 Sandbox가 없습니다. 새로고침하세요.');
      const [id] = active;
      const owner = read().find(profile => profile.vmId === id);
      if (owner && busy.has(owner.id)) throw new Error('Sandbox 작업이 진행 중입니다.');
      await runtime.connect(id);
      return snapshot();
    }
    const profile = read().find(item => item.id === input?.profileId);
    if (action === 'create') {
      const created = { id: randomUUID(), ...details(input, chat) };
      save(created.id, created);
      return snapshot();
    }
    if (!profile) throw new Error('저장된 Sandbox 설정을 찾을 수 없습니다.');
    if (action === 'download') return { xml: sandboxProfile(profile.folder, profile.memoryMb) };
    if (busy.has(profile.id)) throw new Error('Sandbox 작업이 진행 중입니다.');
    if (!['start', 'stop', 'connect', 'probe', 'edit', 'delete'].includes(action)) throw new Error('지원하지 않는 Sandbox 작업입니다.');
    if (['stop', 'delete'].includes(action) && input.confirmed !== true) throw new Error('종료 또는 삭제를 확인하세요.');
    if (action === 'start') {
      if (starting) throw new Error('다른 Sandbox를 시작하고 있습니다.');
      if (!runtime.available()) throw new Error('Hub PC에서 Windows Sandbox CLI를 감지하지 못했습니다.');
      starting = true;
    }
    busy.set(profile.id, action === 'start' ? 'starting' : action === 'stop' ? 'stopping' : 'busy');
    try {
      const active = profile.vmId || action === 'start' ? await runtime.list() : new Set();
      const running = active.has(profile.vmId);
      if (action === 'start') {
        if (running) throw new Error('이 Sandbox는 이미 실행 중입니다.');
        if (active.size) throw new Error('이 PC에서 이미 Sandbox가 실행 중입니다. 기존 Sandbox를 끈 뒤 시작하세요.');
        if (profile.folder && shareableFolder(profile.folder) !== profile.folder) throw new Error('공유 작업 폴더가 변경됐습니다.');
        const vmId = profile.vmId || randomUUID();
        save(profile.id, { ...profile, vmId });
        await runtime.start(vmId, sandboxProfile(profile.folder, profile.memoryMb));
      } else if (action === 'connect') {
        if (!running) throw new Error('Sandbox를 먼저 시작하세요.');
        await runtime.connect(profile.vmId);
      } else if (action === 'probe') {
        if (!running) throw new Error('Sandbox를 먼저 시작하세요.');
        return { probe: await sandboxProbe(runtime, profile.vmId) };
      } else if (action === 'stop') {
        if (running) await runtime.stop(profile.vmId);
        save(profile.id, { ...profile, vmId: undefined });
      } else {
        if (running) throw new Error('실행 중인 Sandbox를 먼저 끄세요.');
        save(profile.id, action === 'edit' ? { id: profile.id, ...details(input, chat, profile) } : null);
      }
    } finally {
      busy.delete(profile.id);
      if (action === 'start') starting = false;
    }
    return snapshot();
  }

  return { snapshot, manage };
}

module.exports = { createSandboxManager };
