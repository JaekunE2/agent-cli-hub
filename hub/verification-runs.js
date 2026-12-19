'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function createVerificationRuns(file) {
  let records = [], warning, readOnly = false;
  try {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(rows)) throw new SyntaxError();
    records = rows.filter(row => typeof row?.id === 'string' && typeof row.path === 'string'
      && typeof row.status === 'string' && (row.kind !== 'behavior' || typeof row.criteria?.behavior === 'string'));
    if (records.length !== rows.length) throw new SyntaxError();
  } catch (err) {
    if (err.code !== 'ENOENT') {
      try {
        if (!(err instanceof SyntaxError) || !fs.lstatSync(file).isFile()) throw err;
        const archive = file + '.damaged-' + randomUUID();
        fs.renameSync(file, archive);
        if (records.length) require('./vault-formats').writeJsonAtomic(file, records);
        warning = '검증 이력에 손상이 있어 원본을 data 폴더에 별도로 보관했습니다.';
        console.warn('[verification]', warning, path.basename(archive));
      } catch {
        readOnly = true;
        warning = '검증 이력을 열 수 없어 저장을 중단했습니다. 파일과 접근 권한을 확인하세요.';
        console.warn('[verification]', warning);
      }
    }
  }
  records = records.map(run => run.status === 'running' ? { ...run, status: 'unknown' } : run);
  const list = sid => records.filter(run => run.sid === sid);
  const forApp = (id, root) => records.filter(run => run.appId === id && run.workspace === root);
  const forTask = (project, task, candidateId) => records.filter(run =>
    run.project === project && run.task === task && run.candidateId === candidateId);
  function add(input) {
    if (readOnly) throw Object.assign(new Error(warning), { status: 503 });
    const previous = records.find(run => run.id === input.previousId);
    if (input.previousId && (!previous || previous.appId !== input.appId || previous.sid !== input.sid || previous.project !== input.project
      || previous.task !== input.task || previous.scheduleRunId !== input.scheduleRunId ||
      previous.candidateId !== input.candidateId || previous.path !== input.path
      || previous.kind !== input.kind || JSON.stringify(previous.criteria) !== JSON.stringify(input.criteria))) {
      throw Object.assign(new Error('Verification criteria changed'), { status: 409 });
    }
    // Opening the same completed turn on another device should not create another run.
    const key = run => JSON.stringify([run.sid, run.at, run.kind, run.path, run.version, run.criteria, run.evidence]);
    const existing = !input.previousId && input.kind !== 'behavior' && records.find(run => key(run) === key(input));
    if (existing) return existing;
    const run = { ...input, id: randomUUID(), createdAt: Date.now(), group: previous?.group || randomUUID() };
    const next = [run, ...records].slice(0, 150);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = file + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(temporary, file);
    records = next;
    return run;
  }
  function attention() {
    const seen = new Set();
    return records.filter(run => {
      if (run.candidateId || seen.has(run.group) || !['pass', 'fail'].includes(run.status)) return false;
      seen.add(run.group);
      return run.status === 'fail';
    });
  }
  return { list, forTask, forApp, add, attention, warning };
}

const pixel = n => Number.isInteger(n) && n >= 0 && n <= 4294967295;
const count = n => Number.isSafeInteger(n) && n >= 0;
const scopes = ['outside', 'inside', 'unchanged', 'size', 'unavailable'];
async function readVerificationBody(req, cap = 300000) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > cap) {
      req.resume();
      throw Object.assign(new Error('검증 요청이 너무 큽니다.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) || {}; }
  catch { throw Object.assign(new Error('검증 요청 형식이 올바르지 않습니다.'), { status: 400 }); }
}

function runEvidence(kind, criteria, evidence) {
  if (kind === 'data' && count(criteria?.expected) && count(evidence?.actual)) {
    return { criteria: { expected: criteria.expected }, evidence: { actual: evidence.actual },
      status: criteria.expected === evidence.actual ? 'pass' : 'fail' };
  }
  if (kind === 'html' && typeof criteria?.expected === 'string' && criteria.expected.length > 0 && criteria.expected.length <= 180
    && pixel(criteria.outside) && typeof evidence?.actual === 'string' && evidence.actual.length <= 180 && pixel(evidence.outside)) {
    const outsideChanged = criteria.outside !== evidence.outside;
    return { criteria: { expected: criteria.expected, outside: criteria.outside },
      evidence: { actual: evidence.actual, outside: evidence.outside, outsideChanged },
      status: !outsideChanged && criteria.expected === evidence.actual ? 'pass' : 'fail' };
  }
  if (kind !== 'image' || !Array.isArray(criteria?.regions) || !criteria.regions.length
    || criteria.regions.length > 16 || !criteria.regions.every(box =>
      ['x', 'y', 'w', 'h'].every(k => Number.isFinite(box?.[k]) && box[k] >= 0 && box[k] <= 1)
      && box.w > 0 && box.h > 0 && box.x + box.w <= 1.000001 && box.y + box.h <= 1.000001)
    || !['', 'red', 'grayscale'].includes(criteria.color) || !scopes.includes(evidence?.scope)
    || (evidence.colorCheck !== undefined && typeof evidence.colorCheck !== 'boolean')) return null;
  const { baseline } = criteria;
  if (baseline !== null && (!baseline || !count(baseline.width) || !count(baseline.height)
    || !baseline.width || !baseline.height || baseline.width * baseline.height > 4000000
    || !pixel(baseline.all) || !pixel(baseline.outside))) return null;
  const { scope, colorCheck } = evidence;
  return {
    criteria: { regions: criteria.regions.map(({x, y, w, h}) => ({x, y, w, h})), color: criteria.color,
      comment: typeof criteria.comment === 'string' ? criteria.comment.slice(0, 3000) : '', baseline: baseline &&
        { width: baseline.width, height: baseline.height, all: baseline.all, outside: baseline.outside } },
    evidence: { scope, ...(colorCheck === undefined ? {} : { colorCheck }) },
    status: scope === 'unavailable' ? 'unknown'
      : scope === 'inside' && colorCheck !== false ? 'pass' : 'fail',
  };
}

module.exports = { createVerificationRuns, runEvidence, readVerificationBody };
