'use strict';
const { controlUrl } = require('./runtime');

function parseArgs(argv) {
  const args = [];
  const flags = {};
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        if (key === 'file') files.push(next);
        else flags[key] = next;
        i++;
      }
    } else {
      args.push(token);
    }
  }
  return { args, flags, files };
}

async function req(pathname, method = 'GET', body) {
  const res = await fetch(`${controlUrl}${pathname}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(body?.prompt ? 185000 : 65000),
  }).catch((err) => {
    throw new Error(`OpenClaw 컨트롤 서버(${controlUrl})에 연결할 수 없습니다. 먼저 앱을 시작하세요. (${err.message})`);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 409 && data.approvalRequired) {
      throw new Error(`${data.error} (실행하려면 --confirm 옵션을 추가하세요)`);
    }
    throw new Error(data.error || `요청 실패 (${res.status})`);
  }
  return data;
}

async function main() {
  const { args, flags, files } = parseArgs(process.argv.slice(2));
  const cmd = args[0] || 'status';

  if (cmd === 'help' || cmd === '-h' || flags.help) {
    console.log([
      '사용법: node apps/openclaw/cli.js <command> [options]',
      '  status [--json]                     환경 및 Gateway 상태 조회',
      '  install                             OpenClaw 설치/준비',
      '  start                               Gateway 시작',
      '  stop                                Gateway 중지',
      '  skills                              설치된 Skills 조회',
      '  outputs [--json]                    저장된 산출물 목록 조회',
      '  run "<prompt>" [--engine auto|openclaw|claude|agy|codex] [--account auto|<id>] [--effort low|medium|high|max] [--model <name>] [--file <p>] [--data <json>] [--out <name>] [--session <id>] [--confirm]',
    ].join('\n'));
    return;
  }

  if (cmd === 'status') {
    const data = await req('/api/status');
    if (flags.json) return console.log(JSON.stringify(data, null, 2));
    console.log(`컨트롤러: ${data.env.controlUrl} (v${data.version})`);
    console.log(`실행 모드: ${data.env.execMode}`);
    console.log(`Gateway: ${data.env.gatewayHealthy ? '실행 중' : '중지됨'} (${data.env.gatewayUrl})`);
    console.log(`OpenClaw: ${data.env.openclaw.found ? `${data.env.openclaw.version || '설치됨'} (${data.env.openclaw.source})` : '미설치'}`);
    console.log(`Node: ${data.env.nodeVersion || '?'} (${data.env.nodeCompatible ? 'OK' : '24.16+ 필요'})`);
    return;
  }

  if (cmd === 'install') {
    const data = await req('/api/openclaw/install', 'POST', {});
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (cmd === 'start') {
    const data = await req('/api/openclaw/start', 'POST', {});
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (cmd === 'stop') {
    const data = await req('/api/openclaw/stop', 'POST', {});
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (cmd === 'skills') {
    const data = await req('/api/openclaw/skills');
    console.log(data.output || '');
    return;
  }

  if (cmd === 'outputs') {
    const data = await req('/api/openclaw/outputs');
    if (flags.json) return console.log(JSON.stringify(data, null, 2));
    if (!data.outputs?.length) return console.log('(저장된 산출물이 없습니다)');
    for (const o of data.outputs) console.log(`${o.name}\t${o.size}B\t${o.path}`);
    return;
  }

  if (cmd === 'run') {
    const prompt = args.slice(1).join(' ').trim();
    if (!prompt) throw new Error('실행할 prompt를 입력하세요.');
    let parsedData = flags.data;
    if (typeof parsedData === 'string') {
      try { parsedData = JSON.parse(parsedData); } catch {}
    }
    const data = await req('/api/openclaw/run', 'POST', {
      prompt,
      engine: flags.engine || 'auto',
      accountId: flags.account || 'auto',
      effort: flags.effort || '',
      model: flags.model || '',
      files,
      data: parsedData,
      confirmed: Boolean(flags.confirm),
      outputName: flags.out || '',
      cliArgs: flags['cli-args'] || '',
      cliBin: flags['cli-bin'] || '',
      sessionId: flags.session || process.env.CCD_SESSION || '',
    });
    if (data.output) console.log(data.output);
    if (data.outputFile) console.error(`[산출물] ${data.outputFile}${data.artifactRegistered ? ' (세션 아티팩트 등록됨)' : ''}`);
    if (!data.output) console.log(JSON.stringify(data, null, 2));
    return;
  }

  throw new Error(`알 수 없는 명령: ${cmd} (help 참고)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
