'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { publish } = require('./schedule-store');
const { reviewRegion } = require('./artifact-review-region');

const MAX = 8 * 1024 * 1024;
const ID = /^[a-f0-9-]{36}$/;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

function createArtifactReviews(root, { list, index, terms, termSessionId, serve }) {
  const rows = dir => fs.existsSync(dir)
    ? fs.readdirSync(dir).filter(id => ID.test(id)).flatMap(id => {
      try { return [JSON.parse(fs.readFileSync(path.join(dir, id, 'review.json'), 'utf8'))]; }
      catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    }) : [];
  const snapshot = file => {
    const fd = fs.openSync(file, 'r');
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.size > MAX) fail(413, 'Review snapshot exceeds 8 MiB.');
      const data = Buffer.alloc(st.size + 1);
      const count = fs.readSync(fd, data, 0, data.length, 0);
      if (count !== st.size || fs.fstatSync(fd).mtimeMs !== st.mtimeMs) fail(409, 'Artifact changed while saving the snapshot.');
      return data.subarray(0, count);
    } finally { fs.closeSync(fd); }
  };
  const reviewDir = (scope, file) => path.join(root, createHash('sha256').update(JSON.stringify([scope, file])).digest('hex'));
  const metadata = row => path.join(reviewDir(row.scope, row.path), row.id, 'review.json');
  const fileFor = (row, version) => path.join(path.dirname(metadata(row)), version + row.ext);
  const read = row => JSON.parse(fs.readFileSync(metadata(row), 'utf8'));
  const save = row => publish(metadata(row), row);
  const readRevision = (row, item) => {
    const bytes = snapshot(item.path);
    const before = fs.readFileSync(fileFor(row, 'before'));
    return before.equals(bytes) ? null : bytes;
  };
  const capture = (row, bytes) => {
    fs.writeFileSync(fileFor(row, 'after'), bytes);
    row.state = 'ready';
    save(row);
  };
  const messagesFor = ({targetSid:sid, targetTerm, targetStartedAt, createdAt}) => {
    const term = terms?.get(targetTerm);
    const start = term?.startedAt || term?.meta?.spawnedAt;
    if (!sid && (targetStartedAt != null ? start !== targetStartedAt : start > createdAt)) return [];
    const key = sid || (term && termSessionId?.(term)) || term?.sessionId || term?.meta?.sessionId;
    return (key && index?.get(key)?.msgs) || [];
  };

  return async function handle(url, req, res, body, send) {
    try {
      const q = url.searchParams;
      const sid = q.get('session') || '', termId = q.get('term') || '';
      const file = q.get('path') || '';
      const scope = sid || (termId && 'term:' + termId);
      if (!scope || !file) fail(400, 'Review requires a session and an artifact.');
      const id = q.get('id');
      const find = key => {
        if (typeof key !== 'string' || !ID.test(key)) return;
        try {
          const item = read({scope,path:file,id:key});
          if (item.id === key && item.scope === scope && item.path === file) return item;
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      };
      if (req.method === 'GET' && q.has('version')) {
        const row = find(id);
        const version = q.get('version');
        if (!row || !['before', 'after'].includes(version) || (version === 'after' && !['ready', 'done'].includes(row.state))) {
          fail(404, 'Review snapshot not found.');
        }
        const region = q.has('focus') && row.kind === 'html' && reviewRegion(row);
        return serve(req, res, fileFor(row, version), region && { region, marker: 'review-' + row.id });
      }
      if (req.method === 'GET') {
        const matches = rows(reviewDir(scope, file));
        if (id && !matches.some(row => row.id === id)) fail(404, 'Review not found.');
        const pending = matches.filter(row => ['pending', 'uncertain'].includes(row.state));
        if (pending.length === 1) {
          const [review] = pending;
          const msgs = messagesFor(review);
          const user = msgs.findLastIndex(msg => msg.role === 'user');
          if (user >= 0 && String(msgs[user].text).includes('Review-ID: ' + review.id) &&
              msgs.slice(user + 1).some(msg => msg.role === 'assistant' && !String(msg.text).startsWith('⚙'))) {
            const item = (await list(sid, { termId })).find(candidate => candidate.path === file);
            if (item) {
              // Re-read to avoid overwriting a result accepted while the artifact list was loading.
              const current = read(review);
              if (['pending', 'uncertain'].includes(current.state)) {
                try { const bytes = readRevision(current, item); if (bytes) { capture(current, bytes); Object.assign(review, current); } }
                catch (error) { if (!error.status && error.code !== 'ENOENT') throw error; }
              }
            }
          }
        }
        return send(200, { items: matches.sort((a, b) => b.createdAt - a.createdAt)
          .map(row => {
            const session = row.targetSid && index?.get(row.targetSid);
            const resume = session && { agent: session.agent || 'claude', cwd: session.cwd, title: session.title };
            return { ...row, resume, region: reviewRegion(row) };
          }) });
      }
      if (req.method !== 'POST') fail(405, 'Method not allowed.');
      const input = await body();
      let row = id && find(id);
      if (id && !row) fail(404, 'Review not found.');
      if (input.operation === 'complete') {
        if (row?.state !== 'ready') fail(409, 'Capture a changed file before completing the review.');
        row.state = 'done';
        save(row);
        return send(200, { review: row });
      }
      if (['discard', 'sent', 'uncertain'].includes(input.operation)) {
        const next = { sent: 'pending', discard: 'discarded', uncertain: 'uncertain' }[input.operation];
        if (row?.state === next || (next === 'pending' && ['ready','done'].includes(row?.state))) {
          return send(200, { review: row });
        }
        if (row?.state !== 'draft') fail(409, 'Review has already been sent.');
        row.state = next;
        save(row);
        if (row.state === 'discarded') fs.rmSync(fileFor(row, 'before'), { force: true });
        return send(200, { review: row });
      }
      const item = (await list(sid, { termId })).find(candidate => candidate.path === file);
      if (!item || !['image', 'html'].includes(item.kind)) fail(404, 'Reviewable artifact not found.');
      if (input.operation === 'capture') {
        row = row && read(row);
        if (!['pending', 'uncertain'].includes(row?.state)) fail(409, 'Review is not waiting for an update.');
        const bytes = readRevision(row, item);
        if (!bytes) fail(409, 'The artifact has not changed yet.');
        capture(row, bytes);
        return send(200, { review: row });
      }
      if (input.operation !== 'create' || id || typeof input.comment !== 'string' ||
          !input.comment.trim() || input.comment.length > 4000 || typeof input.message !== 'string' ||
          input.message.length > 8000) fail(400, 'Invalid review comment.');
      if (input.parentId && !['ready','done'].includes(find(input.parentId)?.state)) {
        fail(400, 'Original review was not found.');
      }
      const targetTerm = String(input.targetTerm || '').slice(0, 32);
      const term = terms?.get(targetTerm);
      const targetStartedAt = term?.startedAt || term?.meta?.spawnedAt;
      const session = term && (termSessionId?.(term) || term.sessionId || term.meta?.sessionId);
      if ((targetTerm && (!term || term.exited !== null || term.restoring || (input.targetSid && session !== input.targetSid))) ||
          (input.expectedStartedAt != null && targetStartedAt !== input.expectedStartedAt)) {
        return send(409,{error:'세션 상태가 변경되었습니다. 보낼 세션을 확인해 주세요.',delivery:'not-sent'});
      }
      const data = snapshot(item.path);
      const review = {
        id: randomUUID(), scope, path: file, kind: item.kind, ext: path.extname(item.path),
        state: 'draft', comment: input.comment.trim(), message: input.message, parentId: input.parentId || '',
        targetSid: String(session || input.targetSid || '').slice(0, 128), targetTerm, targetStartedAt,
        targetLabel: String(input.targetLabel || '').slice(0, 150),
        createdAt: Date.now(),
      };
      fs.mkdirSync(path.dirname(metadata(review)), { recursive: true });
      fs.writeFileSync(fileFor(review, 'before'), data);
      save(review);
      return send(201, { review });
    } catch (error) {
      if (!error.status && error.code !== 'ENOENT') throw error;
      return send(error.status || 404, { error: error.status ? error.message : 'Artifact file not found.' });
    }
  };
}

module.exports = { createArtifactReviews };
