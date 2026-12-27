'use strict';

function status(job) {
  return {
    ok: job.status !== 'error', status: job.status, jobId: job.id,
    ...(job.cancelled && {cancelled:true}),
    ...(job.mainReview && {mainReview:job.mainReview}),
    reply:job.reply || '', error:job.error || '', agent:job.agent,
    accountId:job.accountId, accountLabel:job.accountLabel,
    model:job.model, effort:job.effort, native:!!job.native,
    ms:job.ms || (Date.now() - job.startedAt),
  };
}

// Observing a job never owns its lifetime. A dropped socket can resume via /status.
function subscribe(job, ws) {
  ws.on('error', cleanup);
  ws.once('close', cleanup);
  ws.on('message', () => ws.close(1008));
  ws.isAlive=true;
  ws.on('pong', () => {ws.isAlive=true;});
  let offset=0, timer, heartbeat;
  if (!job?.socketFeed || job.socketFeed.size>=4) return ws.close(1008);
  function cleanup() {
    clearTimeout(timer);
    clearInterval(heartbeat);
    job?.socketFeed?.delete(schedule);
  }
  function send() {
    timer=null;
    if (ws.readyState!==1) return cleanup();
    if (ws.bufferedAmount>256*1024) return ws.close(1013);
    if (job.status!=='running') {
      cleanup();
      ws.send(JSON.stringify(status(job)));
      return ws.close();
    }
    const delta=job.reply.slice(offset);
    ws.send(JSON.stringify({offset,delta}));
    offset+=delta.length;
  }
  function schedule() {
    timer ||= setTimeout(send,80);
  }
  job.socketFeed.add(schedule);
  heartbeat=setInterval(()=>{if(!timer) send();},10000);
  send();
}

module.exports={status,subscribe};
