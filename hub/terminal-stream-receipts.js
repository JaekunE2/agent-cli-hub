'use strict';
const {createHmac, randomBytes} = require('node:crypto');

const fail = (code,error) => [409,{ok:false,code,error}];
const invalid = () => fail('INVALID_DELIVERY_ID','전송 식별자를 확인하세요.');
const failed = () => fail('INPUT_FAILED','터미널에 키 입력을 전달하지 못했습니다.');

// Keystrokes can be secrets. Keep only a keyed fingerprint in memory for this launch.
module.exports = function streamReceipts() {
  const terms = new WeakMap(), key = randomBytes(32);
  return async (term,deliver,inputId,start,data) => {
    if (deliver && (typeof data !== 'string' || !data || data.length > 400_000)) return failed();
    if (deliver && inputId === undefined) return await deliver() ? [200,{ok:true}] : failed();
    if (!start || start === '0' || !['number','string'].includes(typeof start) ||
        typeof inputId !== 'string' || !/^[0-9a-f]{32}$/.test(inputId)) return invalid();
    let scope = terms.get(term);
    if (scope?.start !== String(start)) {
      if (!deliver) return fail('DELIVERY_MISSING','전송 기록을 확인할 수 없습니다.');
      scope = {start:String(start), rows:new Map()};
      terms.set(term,scope);
    }
    const rows = scope.rows;
    const fingerprint = deliver && createHmac('sha256',key).update(data,'utf16le').digest('hex');
    let row = rows.get(inputId);
    if (row) {
      if (deliver && row.fingerprint !== fingerprint)
        return fail('DELIVERY_CONFLICT','다른 전송에 사용한 식별자입니다.');
      if (row.pending) return [202,{ok:false,code:'DELIVERY_PENDING'}];
    } else {
      if (!deliver) return fail('DELIVERY_MISSING','전송 기록을 확인할 수 없습니다.');
      if (rows.size >= 128) {
        for (const [id,item] of rows) {
          if (!item.pending) { rows.delete(id); break; }
        }
        if (rows.size >= 128) return failed();
      }
      row = {fingerprint,pending:true,ok:false};
      rows.set(inputId,row);
      try { row.ok = await deliver(); }
      finally { row.pending = false; }
    }
    return row.ok ? [200,{ok:true,inputId}] : failed();
  };
};
