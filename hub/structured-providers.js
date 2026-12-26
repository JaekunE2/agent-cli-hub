'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveCliExecutable, enrichedCliEnv } = require('./project-plan');
const { runCodex } = require('./structured-codex');
const { codexStandaloneArgs } = require('./codex-accounts');
const { runAcp } = require('./structured-acp');
const { runClaude } = require('./structured-claude');
const { runLocal } = require('./structured-local');
const { localServers } = require('./local-llm-servers');

const agents = { codex: 'Codex', claude: 'Claude', agy: 'Antigravity', cursor: 'Cursor', local: 'Local LLM' };

function cliLaunch(executable, args, cwd, env) {
  let cmd = resolveCliExecutable(executable);
  if (process.platform === 'win32' && !path.isAbsolute(cmd) && /^[a-z0-9-]+$/i.test(cmd)) {
    const pathValue = Object.entries(env).find(([key]) => key.toLowerCase() === 'path')?.[1] || '';
    cmd = pathValue.split(path.delimiter).filter(Boolean).flatMap(dir =>
      ['.exe', '.cmd'].map(ext => path.join(dir, cmd + ext))).find(candidate => fs.existsSync(candidate)) || cmd;
  }
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)) {
    if (!/^[\p{L}\p{N}_ .:\/\\()-]+$/u.test(cmd)) throw new Error('CLI 실행 경로를 확인하세요.');
    // The command line is fixed. Workspace and prompt never pass through cmd.exe.
    return { cmd: 'cmd.exe', args: ['/d', '/c', 'call', cmd, ...args], cwd, env };
  }
  return { cmd, args, cwd, env, ownedWorker: true };
}

function cursorLaunch(executable, cwd, env, args=['acp']) {
  const launcher = cliLaunch(executable, args, cwd, env);
  if (launcher.cmd !== 'cmd.exe') return launcher;
  const dir = path.dirname(launcher.args[3]);
  const versions = path.join(dir, 'versions');
  const dirs = fs.existsSync(versions) ? fs.readdirSync(versions, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d{4}\.\d{2}\.\d{2}(?:-\d{2}-\d{2}-\d{2})?-[a-f0-9]+$/i.test(entry.name))
    .map(entry => path.join(versions, entry.name)).sort().reverse() : [];
  for (const root of [dir, ...dirs]) {
    const cmd = path.join(root, 'node.exe'), index = path.join(root, 'index.js');
    if (fs.existsSync(cmd) && fs.existsSync(index)) return { cmd, args: [index, ...args], cwd, env, ownedWorker: true };
  }
  return launcher;
}

function providers(hub) {
  const servers = localServers(hub);
  const activeAgy = () => hub.agySwap?.getFast().accounts.find(account => account.active)?.id;
  function accounts(agent, serverId) {
    if (agent === 'local') return (servers.get(serverId)?.models || []).map(id => ({ id, label: id }));
    if (agent === 'claude') return [{ id: 'api', label: 'Anthropic API 키' }];
    if (agent === 'cursor') return [{ id: 'local', label: 'Cursor CLI 계정 또는 실행 환경 API 키' }];
    const entries = hub.projectAccounts.list(agent);
    if (agent === 'agy') {
      const active = activeAgy();
      return active ? entries.filter(entry => entry.id === active) : [{ id: 'local', label: '현재 Antigravity CLI 로그인' }];
    }
    return entries;
  }
  async function run(chat, text, control) {
    const { agent, account, cwd } = chat;
    if (agent === 'local' && (chat.projectReadOnly || chat.messages.at(-1)?.origin === 'operator')) {
      const { localDirectTarget, runLocalDirect } = require('./structured-local-direct');
      const controller = new AbortController();
      control.onStop(() => controller.abort());
      if (control.stopped()) return 'stopped';
      try {
        const target = await localDirectTarget(hub, chat.serverId, account, chat.effort);
        const reply = await runLocalDirect(hub, target, cwd, text, controller.signal, control.delta, true);
        control.finishText(reply);
        return 'done';
      } catch (error) {
        if (controller.signal.aborted) return 'stopped';
        throw error;
      }
    }
    if (agent === 'local') return runLocal(servers.get(chat.serverId), chat, control, undefined, hub.unifiedVault, hub, chat.messages.at(-1)?.text);
    const env = enrichedCliEnv();
    if (agent === 'claude') {
      delete env.CLAUDE_CODE_OAUTH_TOKEN;
      return runClaude(env, chat, text, control);
    }
    if (!accounts(agent).some(entry => entry.id === account)) throw new Error('세션에 지정된 계정을 확인하세요.');
    if (agent === 'cursor') {
      const local = path.join(process.env.LOCALAPPDATA || '', 'cursor-agent', 'cursor-agent.cmd');
      const exe = hub.config?.cursorAgent || (fs.existsSync(local) ? local : 'cursor-agent');
      return runAcp(cursorLaunch(exe, cwd, env), chat, text, control);
    }
    if (account !== 'local') Object.assign(env, hub.projectAccounts.resolve(agent, account).env);
    if (agent === 'codex') {
      env.CODEX_HOME ||= path.join(os.homedir(), '.codex');
      delete env.OPENAI_API_KEY;
      const exe = hub.codexExe();
      const args = [...codexStandaloneArgs(exe), 'app-server'];
      return runCodex(cliLaunch(exe, args, cwd, env), chat, text, control);
    }
    const exe = hub.agyExe();
    const args = ['acp'];
    delete env.GEMINI_API_KEY;
    delete env.GOOGLE_API_KEY;
    return runAcp(cliLaunch(exe, args, cwd, env), chat, text, control);
  }
  return { accounts, run, localAvailable: () => servers.list().some(server => server.models.length > 0) };
}

module.exports = { agents, providers, cursorLaunch };
