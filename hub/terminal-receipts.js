'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');

const fail = (code, error) => [409, { ok: false, code, error }];
const uncertain = () => fail('DELIVERY_UNKNOWN', '이전 전송을 확인할 수 없어 중복 실행을 막았습니다. 대화 기록을 확인하세요.');
const digest = data => createHash('sha256').update(data).digest('hex');

const queueKey=id=>id && 'delivery-'+digest(id);

function terminalReceipts(base, launch = false, terms) {
  const dir = base && path.join(base, 'data', launch ? 'terminal-launches' : 'terminal-receipts');
  const active = new Map();
  // The reservation is durable before dispatch. A locked file after dispatch must not
  // turn an actual success into a rejection. Keep only the redacted receipt.
  const unsaved = new Map();
  function save(file, receipt) {
    try {
      writeJsonAtomic(file, receipt);
      unsaved.delete(file);
    } catch (error) {
      if (unsaved.has(file)) return;
      if (unsaved.size >= 128) unsaved.delete(unsaved.keys().next().value);
      receipt = JSON.parse(JSON.stringify(receipt));
      unsaved.set(file, receipt);
      console.warn('[terminal-receipt] save deferred', error.code || error.name);
      setTimeout(() => {
        if (unsaved.get(file) !== receipt) return;
        const row = readJsonSafe(file);
        if (row?.hash === receipt.hash && !row.result) save(file, receipt);
      }, 1000).unref();
    }
  }
  let sweep = 0;
  async function cleanup() {
    const cutoff = Date.now() - 7 * 86400000;
    const names=await fs.promises.readdir(dir);
    for (const name of names) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const file=path.join(dir,name);
      try {
        const st=await fs.promises.lstat(file);
        if(!st.isFile() || st.mtimeMs>=cutoff)continue;
        // Recheck a candidate just before removal, never an in-flight replacement.
        const current=fs.lstatSync(file);
        if(current.isFile() && current.ino===st.ino && current.mtimeMs===st.mtimeMs)
          fs.unlinkSync(file);
      } catch { /* Another worker may have retired the same receipt. */ }
    }
  }

  return async (body, deliver, scope = '', poll = false) => {
    const id = body.deliveryId;
    if (!dir || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(id))
      return fail('INVALID_DELIVERY_ID', '전송 식별자를 확인하세요.');
    const compact = Object.hasOwn(body,'receiptDigest');
    if (compact && (!poll || deliver || launch || Object.keys(body).length !== 2 ||
        typeof body.receiptDigest !== 'string' || !/^[0-9a-f]{64}$/.test(body.receiptDigest)))
      return fail('INVALID_RECEIPT', '전송 확인 정보가 올바르지 않습니다.');
    const hash = compact ? null : digest(scope + JSON.stringify(body, Object.keys(body).sort()));
    // Bind short lookups to the same endpoint as the original request.
    const matches = stored => compact
      ? typeof stored === 'string' && digest('receipt-v1:'+scope+stored) === body.receiptDigest
      : stored === hash;
    const file = path.join(dir, digest(id) + '.json');
    const conflict = () => fail('DELIVERY_CONFLICT', '다른 전송에 사용한 식별자입니다.');
    const pending = active.get(id);
    if (pending) {
      if (!matches(pending.hash)) return conflict();
      if (poll && !deliver) return [202, {ok:false, code:'DELIVERY_PENDING'}];
      return pending.promise;
    }
    const lookup=()=>{
      try {
        const row = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!matches(row.hash)) return conflict();
        if(row.result)return [200, { ...row.result, replayed: true }];
        const deferred = unsaved.get(file);
        if (deferred && deferred.hash === row.hash) {
          save(file, deferred);
          return [200, { ...deferred.result, replayed: true }];
        }
        // A PTY can persist the queue just before the dashboard loses its acknowledgement.
        const term=!launch && !scope && terms?.get(String(body.id));
        if(term && body.expectedStartedAt && body.expectedStartedAt===(term.startedAt||term.meta?.spawnedAt)){
          const queueId=queueKey(id);
          const item=term.meta?.queuedChat?.find(i=>i.id===queueId);
          if(item)return [200,{ok:true,queued:true,queueId,queueState:require('./chat-queue-state').chatQueueState(term,item),replayed:true}];
          const receipt=term.meta?.queuedChatReceipts?.find(i=>i.id===queueId);
          if(receipt && ['confirmed','acknowledged'].includes(receipt.state))return [200,{ok:true,replayed:true}];
        }
        return uncertain();
      } catch (error) {
        return error.code==='ENOENT'?fail('DELIVERY_MISSING','전송 기록을 확인할 수 없습니다.'):uncertain();
      }
    };
    if (!deliver) return lookup();
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ hash }), { flag: 'wx' });
      unsaved.delete(file);
    } catch (error) {
      if (error.code === 'EEXIST') return lookup();
      return fail('RECEIPT_STORAGE', '접수 기록을 저장할 수 없어 전송을 중단했습니다.');
    }
    const promise = Promise.resolve().then(deliver).then(([status, data]) => {
      if (data?.ok) {
        const { ok, queued, queueId, queueState, immediate } = data;
        const result = launch ? { ok, id: data.id, startedAt: data.startedAt, existing: data.existing, recovered: data.recovered, context: data.context, isolatedBranch:data.isolatedBranch }
          : { ok, queued, queueId, queueState, immediate, ...(data.promptDigest && { promptDigest: data.promptDigest }) };
        save(file, { hash, result });
      } else if (data?.delivery === 'not-sent') fs.unlinkSync(file);
      return [status, data];
    }).finally(() => active.delete(id));
    active.set(id, { hash, promise });
    if(Date.now()>=sweep){
      sweep=Date.now()+3600000;
      setImmediate(()=>cleanup().catch(()=>{}));
    }
    return promise;
  };
}

module.exports = { terminalReceipts,queueKey };
