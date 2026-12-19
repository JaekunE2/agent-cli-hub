'use strict';

const { createReadStream } = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { inspectAudio } = require('./audio-format');

const TERMINAL = new Set(['done', 'failed']);

module.exports = ({ api, die, pos, flags, settings, BASE }) => ({
  commands: {
    async 'clova-note'() {
      const action = pos[1] || 'status';
      if (!['upload', 'status'].includes(action)) die('Usage: ccd clova-note upload <audio...> [--wait] [--summarize] | status [--json]');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(BASE).hostname)) die('녹음 파일 작업은 Clova Note 앱이 설치된 Hub PC에서 실행하세요.');
      const port = Number(settings.CLOVA_NOTE_PORT || process.env.CLOVA_NOTE_PORT || 4790);
      if (!Number.isInteger(port) || port < 1 || port > 65535) die('Clova Note 앱 포트 설정을 확인하세요.');
      const base = 'http://127.0.0.1:' + port;
      async function request(route, opts = {}) {
        const res = await fetch(base + route, { redirect: 'error', signal: AbortSignal.timeout(180000), ...opts });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || 'Clova Note HTTP ' + res.status);
        return data;
      }

      if (action === 'status') {
        const result = await request('/api/cloud-upload').catch(() => die('앱 관리에서 Clova Note 앱을 먼저 시작하세요.'));
        const jobs = result.jobs || (result.job ? [result.job] : []);
        return console.log(flags.json ? JSON.stringify(jobs) : jobs.map(line).join('\n') || '접수한 녹음 파일이 없습니다.');
      }

      const files = pos.slice(2);
      if (!files.length || files.length > 10) die('한 번에 녹음 파일 경로 1~10개를 지정하세요.');
      const rejected = [];
      const selected = [];
      for (const input of files) {
        const file = path.resolve(input);
        const name = path.basename(file);
        try { selected.push({ file, name, size: await inspectAudio(file) }); }
        catch (err) { rejected.push({ name, error: err.message }); }
      }
      if (!selected.length) die(rejected.map(line).join('\n'));
      let status = await request('/api/status', { signal: AbortSignal.timeout(1500) }).catch(() => null);
      if (!status) {
        const started = await api('/api/apps/clova-note/run', { actionId: 'start' });
        if (!started.ok && !started.run) die(started.error || 'Clova Note 앱을 시작하지 못했습니다.');
        for (let attempt = 0; !status && attempt < 12; attempt++) {
          await sleep(500);
          status = await request('/api/status', { signal: AbortSignal.timeout(1500) }).catch(() => null);
        }
      }
      if (!status?.cloudBatchAvailable) die('앱 관리에서 최신 Clova Note Vault를 시작하세요.');
      if (!status.hasSession) die('Clova Note 앱의 로그인 · 설정에서 네이버 계정을 먼저 연결하세요.');

      const accepted = [];
      for (const { file, name, size } of selected) {
        const query = new URLSearchParams({ queue: '1', filename: name });
        try {
          const result = await request('/api/cloud-upload?' + query, {
            method: 'POST',
            headers: { 'x-clova-upload': '1', 'content-length': String(size) },
            body: createReadStream(file), duplex: 'half',
          });
          accepted.push(result.job);
          if (!flags.json) console.log(line(result.job));
        } catch (err) { rejected.push({ name, error: err.message }); }
      }
      const results = (flags.wait || flags.summarize) && accepted.length
        ? await waitForVault(accepted, request)
        : accepted;
      if (flags.summarize) {
        for (const job of results.filter(item => item.phase === 'done')) {
          try {
            const summary = await request('/api/note/naver-summary', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ file: job.filename, generate: true }),
              signal: AbortSignal.timeout(190000),
            });
            job.summaryFile = summary.path;
            job.summaryPhase = summary.phase;
            job.naverUrl = summary.url;
          } catch (err) { job.summaryError = err.message; }
        }
      }
      if (flags.json) console.log(JSON.stringify({ jobs: results, rejected }));
      else {
        if (results !== accepted) results.forEach(job => console.log(line(job)));
        rejected.forEach(job => console.error(line(job)));
      }
      if (rejected.length || results.some(job => job.phase === 'failed' || job.summaryError)) process.exitCode = 1;
    },
  },
});

async function waitForVault(accepted, request) {
  const results = new Map(accepted.map(job => [job.id, job]));
  const deadline = Date.now() + 3 * 60 * 60 * 1000;
  while ([...results.values()].some(job => !TERMINAL.has(job.phase))) {
    if (Date.now() > deadline) throw new Error('전사가 계속 진행 중입니다. ccd clova-note status로 확인하세요.');
    await sleep(3000);
    const result = await request('/api/cloud-upload');
    for (const job of result.jobs) if (results.has(job.id)) results.set(job.id, job);
  }
  return [...results.values()];
}

function line(job) {
  return [job.name, job.phase, Number.isFinite(job.progress) ? job.progress + '%' : '',
    job.filename, job.summaryFile, job.summaryPhase === 'pending' ? '네이버 요약 진행 중' : '',
    job.summaryPhase === 'pending' ? job.naverUrl : '', job.error || job.summaryError].filter(Boolean).join(' · ');
}
