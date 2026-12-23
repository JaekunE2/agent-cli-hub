'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');

// Only the local Relay service signs a workflow. A browser-supplied mode is not a credential.
function sign(token,{agent,question,workflowId,issuedAt}) {
  return createHmac('sha256',token)
    .update(JSON.stringify(['relay-workflow-v1',workflowId,issuedAt,agent,question])).digest('hex');
}

function verify(token,body,proof) {
  if (!token || typeof proof!=='string' || !/^[a-f0-9]{64}$/.test(proof)
      || !/^[a-f0-9-]{36}$/.test(body.workflowId) || !Number.isSafeInteger(body.issuedAt)
      || Math.abs(Date.now()-body.issuedAt)>60000 || !['codex','claude','agy'].includes(body.agent)
      || body.caller!=='ai' || body.depth || body.allowReadTools!==false) return false;
  return timingSafeEqual(Buffer.from(sign(token,body)),Buffer.from(proof));
}
module.exports={sign,verify};
