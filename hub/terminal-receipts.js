'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic } = require('./vault-formats');

const fail = (code, error) => [409, { ok: false, code, error }];
const uncertain = () => fail('DELIVERY_UNKNOWN', '이전 전송을 확인할 수 없어 중복 실행을 막았습니다. 대화 기록을 확인하세요.');
const digest = data => createHash('sha256').update(data).digest('hex');

function terminalReceipts(base, launch = false) {
  const dir = base && path.join(base, 'data', launch ? 'terminal-launches' : 'terminal-receipts');
  const active = new Map();
  let sweep = 0;
  function cleanup() {
    if (Date.now() < sweep) return;
    sweep = Date.now() + 3600000;
    for (const name of fs.readdirSync(dir)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const file = path.join(dir, name);
      if (fs.statSync(file).mtimeMs < Date.now() - 7 * 86400000) fs.unlinkSync(file);
    }
  }

  return async (body, deliver) => {
    const id = body.deliveryId;
    if (!dir || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(id))
      return fail('INVALID_DELIVERY_ID', '전송 식별자를 확인하세요.');
    const hash = digest(JSON.stringify(body, Object.keys(body).sort()));
    const file = path.join(dir, digest(id) + '.json');
    const conflict = () => fail('DELIVERY_CONFLICT', '다른 전송에 사용한 식별자입니다.');
    const pending = active.get(id);
    if (pending) return pending.hash === hash ? pending.promise : conflict();
    const lookup=()=>{
      try {
        const row = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (row.hash !== hash) return conflict();
        return row.result ? [200, { ...row.result, replayed: true }] : uncertain();
      } catch (error) {
        return error.code==='ENOENT'?fail('DELIVERY_MISSING','전송 기록을 확인할 수 없습니다.'):uncertain();
      }
    };
    if (!deliver) return lookup();
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ hash }), { flag: 'wx' });
    } catch (error) {
      if (error.code === 'EEXIST') return lookup();
      return fail('RECEIPT_STORAGE', '접수 기록을 저장할 수 없어 전송을 중단했습니다.');
    }
    const promise = Promise.resolve().then(deliver).then(([status, data]) => {
      if (data?.ok) {
        const { ok, queued, queueId, queueState, immediate } = data;
        const result = launch ? { ok, id: data.id, startedAt: data.startedAt, existing: data.existing, recovered: data.recovered, context: data.context }
          : { ok, queued, queueId, queueState, immediate, ...(data.promptDigest && { promptDigest: data.promptDigest }) };
        writeJsonAtomic(file, { hash, result });
      } else if (data?.delivery === 'not-sent') fs.unlinkSync(file);
      return [status, data];
    }).finally(() => active.delete(id));
    active.set(id, { hash, promise });
    try { cleanup(); } catch {}
    return promise;
  };
}

module.exports = { terminalReceipts };
