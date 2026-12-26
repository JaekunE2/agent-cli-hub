'use strict';
const { randomBytes } = require('node:crypto');
const { redactSecrets } = require('./ai-delegation');

const settled = row => ['done','failed','stopped','unverified','no-report'].includes(row.status);
function newRequest(agent, channel, source) {
  return { requestId: randomBytes(12).toString('hex'), agent, channel, source,
    startedAt: Date.now(), status: 'sending', percent: null, message: '', history: [], waits: [] };
}

function record(row, at) {
  const now = Date.now();
  row.history.push({ at: at >= row.startedAt && at <= now ? at : now, percent: row.percent, message: row.message });
  if (row.history.length > 100) row.history.splice(0, row.history.length - 100);
}

function report(row, percent, raw, at) {
  if (settled(row) || typeof raw !== 'string' || !raw.trim() ||
      percent !== null && (!Number.isInteger(percent) || percent < 0 || percent > 100)) return false;
  const message = redactSecrets(raw).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0,180);
  if (!message) return false;
  if (percent === 100) {
    if (row.candidate === message) return false;
    row.candidate = message;
    return true;
  }
  if (row.history.some(item => item.percent === percent && item.message === message)) return false;
  delete row.candidate;
  Object.assign(row, { percent, message });
  if (row.status === 'sending') row.status = 'running';
  record(row,at);
  return true;
}

function transition(row, status, info = {}) {
  if (settled(row) || status === row.status) return false;
  if (status === 'done') {
    if (info.wait) status = info.wait;
    else if (info.failed) status = 'failed';
    else if (row.status === 'waiting' || row.status === 'approval') return false;
    else if (!info.final || info.unresolved) {
      status = 'unverified';
      row.reason = info.unresolved ? 'checks' : 'reply';
    }
    else if (row.candidate) {
      row.message = row.candidate;
      row.percent = 100;
      record(row);
    } else {
      status = row.history.length ? 'unverified' : 'no-report';
      if (row.history.length) row.reason = 'report';
    }
  }
  if (row.status !== status) {
    const now = Date.now();
    if (row.waitingSince && now > row.waitingSince) {
      if (!row.waits) { row.waits=[]; row.partialWaits=true; }
      row.waits.push({kind:row.status, start:row.waitingSince, end:now});
      if (row.waits.length>64) { row.waits.shift(); row.partialWaits=true; }
    }
    if (status==='approval' || status==='waiting') row.waitingSince=now;
    else delete row.waitingSince;
    if (status==='running' && !row.deliveredAt && !row.history.length) row.deliveredAt=now;
  }
  row.status = status;
  if (settled(row)) {
    if(info.checks?.length || info.plan || info.contextPct!=null)row.activity={
      ...row.activity,...(info.plan && {plan:info.plan}),...(info.contextPct!=null && {contextPct:info.contextPct}),
      ...(info.moreChecks && {moreChecks:true}),
      ...(info.checks?.length && {checks:require('./check-metrics').checkSummary(info.checks)})
    };
    row.endedAt = Date.now();
    delete row.candidate;
  }
  return true;
}

// A failed attempt does not veto a later successful check of the same command.
function unresolved(items = []) {
  const latest = new Map();
  for (const item of items) latest.set(item.checkKey || item.command || item.name, item.failed || ['running','failed','stopped'].includes(item.outcome));
  return [...latest.values()].some(Boolean);
}

module.exports = { newRequest, report, transition, settled, unresolved };
