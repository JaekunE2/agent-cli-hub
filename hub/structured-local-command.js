'use strict';

const { execFile } = require('node:child_process');
const { redactSecrets } = require('./ai-delegation');

const string = { type: 'string' };
const argumentsError = message => Object.assign(new Error(message), { code: 'TOOL_ARGUMENTS' });
const marker = '\n...(truncated)...\n';
const bounded = (text, limit) => text.length <= limit ? text
  : text.slice(0, limit - Math.floor(limit / 2) - marker.length) + marker + text.slice(-Math.floor(limit / 2));

function invoke(cwd, signal, executable, args, { input, env = process.env, timeout = 120000, rawStdout = false } = {}) {
  return new Promise(resolve => {
    const child = execFile(executable, args, {
      cwd, env, signal, timeout, windowsHide: true, maxBuffer: 256 * 1024,
    }, (error, stdout, stderr) => {
      const status = error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'output_limit'
        : error?.killed && !signal.aborted ? 'timeout' : error?.code || null;
      resolve({
        ok: !error, exitCode: Number.isInteger(error?.code) ? error.code : error ? null : 0,
        ...(typeof status === 'string' ? { failure: status } : {}),
        stdout: rawStdout ? stdout.slice(0, 6000) : bounded(redactSecrets(stdout), 6000), stderr: bounded(redactSecrets(stderr), 3000),
      });
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
}

function localCommandTools(cwd, control, signal, autoApprove = () => false, directory = () => cwd) {
  const command = async ({ command, args = [], script, cwd: requestedCwd }) => {
    const workdir = directory(requestedCwd);
    const shell = script !== undefined;
    if (shell) {
      if (command !== undefined || !Array.isArray(args) || args.length || typeof script !== 'string' || !script.trim() || /[\x00-\x1f]/.test(script) || script.length > 1200) {
        throw argumentsError('Provide one shell script line without command or args');
      }
      [command, ...args] = process.platform === 'win32'
        ? ['powershell.exe', '-NoProfile', '-Command', '$OutputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); ' + script]
        : ['/bin/sh', '-c', script];
    }
    if (typeof command !== 'string' || !command.trim() || command.length > 260 || /[\x00-\x1f]/.test(command) ||
      !Array.isArray(args) || args.length > 30 || args.some(arg => typeof arg !== 'string' || /[\x00-\x1f]/.test(arg))) {
      throw argumentsError('Provide an executable and an array of arguments. For example: {"command":"node","args":["--version"]}. Keep shell commands in the script field.');
    }
    const preview = JSON.stringify([command, ...args]);
    if (preview.length > 1500) throw argumentsError('Command and arguments are too long for the approval prompt');
    const choice = autoApprove() === true ? 'allow' : await control.ask('Hub 작업 폴더에서 명령을 실행할까요?\n' + workdir + '\n' + preview,
      [{ value: 'allow', label: '실행 승인' }, { value: 'deny', label: '거부' }], 'deny');
    signal.throwIfAborted();
    if (choice !== 'allow') throw Object.assign(new Error('The user did not approve this command'), { code: 'TOOL_DENIED' });
    let result = await invoke(workdir, signal, command, args);
    if (result.failure === 'ENOENT' && process.platform === 'win32' && /^node(?:\.exe)?$/i.test(command)) {
      signal.throwIfAborted();
      result = await invoke(workdir, signal, process.execPath, args);
    }
    if (result.failure === 'ENOENT') {
      const label = redactSecrets(command);
      const hint = process.platform === 'win32' ? 'Use an installed executable with an absolute path, or use script for PowerShell commands and built-ins.' : 'Use an installed executable with an absolute path, or use script for shell built-ins.';
      throw Object.assign(new Error(`Executable not found: ${label}. ${hint}`), { code: result.failure });
    }
    if (!result.ok) throw Object.assign(new Error(JSON.stringify(result)), { code: result.failure });
    return result;
  };
  const spec = [command, 'Run an executable in the Hub session workspace under the Hub command approval setting. Returns exit code and output. Pass an executable and args, or pass script to run one shell command line. cwd may name a user-approved workspace folder.', {
    type: 'object', properties: { command: string, args: { type: 'array', items: string }, script: string, cwd: string },
    oneOf: [
      { required: ['command'], not: { required: ['script'] } },
      { required: ['script'], not: { required: ['command'] } },
    ],
  }];
  return { run_command: spec, exec: spec };
}

module.exports = { localCommandTools, invoke };
