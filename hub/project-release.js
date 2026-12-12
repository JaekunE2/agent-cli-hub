'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { writeJsonAtomic } = require('./vault-formats');

function releaseFile(baseDir, id) {
  const key = createHash('sha256').update(id).digest('hex');
  return path.join(baseDir, 'data', 'project-releases', key + '.json');
}

function readReleaseRecords(file) {
  try {
    const records = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('배포 기록 형식 오류');
    return records;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

function deployment(baseDir, project, version, input, cached) {
  const file = releaseFile(baseDir, project.id);
  const commit = version.completedCommit;
  const eligible = !version.snapshotId && typeof commit === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(commit);
  if (!eligible) return input ? null : 0;
  const records = cached || readReleaseRecords(file);
  const saved = records[version.number];
  const at = saved?.commit === commit && Number.isSafeInteger(saved.at) && saved.at > 0 && saved.at <= Date.now() ? saved.at : 0;
  if (!input) return at;
  if (input.commit !== commit || input.revision !== project.revision || input.expectedAt !== at) return null;
  const confirmedAt = input.confirmed ? Date.now() : 0;
  if (confirmedAt) records[version.number] = { commit, at: confirmedAt };
  else delete records[version.number];
  writeJsonAtomic(file, records);
  return confirmedAt;
}

function verificationScope(project, task) {
  const version = project.versions?.find(v => v.number === task.version);
  const last = task.lastRun;
  return { projectVersion:task.version || '', taskStartedAt:last?.startedAt || 0,
    attempt:last?.apiAttemptId || last?.fileRunId || last?.termId || '',
    versionCreatedAt:version?.createdAt || 0, completedCommit:version?.completedCommit || '' };
}

function earlierVerification(run, scope) {
  if (run.taskScope) {
    for (const key of ['projectVersion','taskStartedAt','versionCreatedAt','attempt']) {
      if (run.taskScope[key] !== scope[key]) return true;
    }
  }
  return !(run.createdAt >= Math.max(scope.versionCreatedAt,scope.taskStartedAt))
    || !!(scope.completedCommit && run.status !== 'running' && run.commit !== scope.completedCommit);
}

// The store returns newest first, including the running entry behind each result.
function behaviorStatus(runs, task, version) {
  const scope = verificationScope({ versions:[version] }, task);
  const groups = new Map();
  for (const run of runs) {
    if (run.kind !== 'behavior' || groups.has(run.group) || !(run.createdAt >= Math.max(scope.versionCreatedAt,scope.taskStartedAt))) continue;
    groups.set(run.group, earlierVerification(run,scope) ? 'unknown' : run.status);
  }
  const states = [...groups.values()];
  if (states.includes('fail')) return 'fail';
  if (states.includes('running')) return 'running';
  return states.length && states.every(status => status === 'pass') ? 'pass' : 'unknown';
}

function releaseSummary(baseDir, project, runs) {
  let records;
  try { records = readReleaseRecords(releaseFile(baseDir, project.id)); } catch {}
  const rows = new Map((project.versions || []).map(version => [version.number, {
    number: version.number, confirmedAt: records ? deployment(baseDir,project,version,null,records) : null,
    pass:0, fail:0, unknown:0, running:0, version
  }]));
  for (const task of project.tasks) {
    const row = rows.get(task.version);
    if (row) row[behaviorStatus(runs?.forTask(project.id, task.id) || [], task, row.version)]++;
  }
  return [...rows.values()].map(({version,...rest})=>rest);
}

module.exports = { releaseFile, deployment, behaviorStatus, releaseSummary, verificationScope, earlierVerification };
