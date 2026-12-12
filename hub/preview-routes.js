'use strict';
const { localAccess } = require('./schedule-api-input');
const { readVerificationBody } = require('./verification-runs');
const { workspace, isolate } = require('./preview-workspace');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs/promises');
const { openPreview } = require('./preview-browser');
const { control } = require('./preview-control');

module.exports = function previewRoutes(hub) {
  const runs = new Map();
  const history = require('./preview-history')(hub.baseDir);
  const keysFor = (root, scope) => require('./preview-keys')(hub, history, root, scope);
  const owner = (keys, id) => keys.find(k => history.list(k).some(row => row.id === id)) || keys[0];
  const {validate,scenario}=require('./preview-scenario');
  const videos = path.join(hub.baseDir, 'data', 'preview-videos');
  return async (p, req, res, send) => {
    if (p !== '/api/preview') return false;
    res.setHeader('Cache-Control', 'no-store');
    if (!localAccess(req) || req.method !== 'POST') {
      send(res, 403, { error: 'Hub가 설치된 PC에서 실행하세요.' });
      return true;
    }
    try {
      let b = await readVerificationBody(req, 128000);
      if (b.op==='test-files') {
        const files=await require('./candidate-chat').testsIn(await workspace(hub,b));
        send(res,200,{files});
        return true;
      }
      if (b.op==='setup') {
        const setup=require('./preview-browser').previewSetup();
        if(setup.ready && b.suggest===true)setup.plan=await require('./preview-plan').plan(await workspace(hub,b));
        send(res,200,setup);
        return true;
      }
      if (['history','report','observe'].includes(b.op)) {
        const keys=keysFor(await workspace(hub,b),b);
        if(b.op==='history') {
          const active=[...runs.values()].filter(r=>keys.includes(r?.key) && r.scope.op==='scenario')
            .map(r=>({id:r.id,entry:r.site.entry,progress:r.progress}));
          const reports=keys.flatMap(history.list).sort((a,b)=>b.at-a.at).slice(0,10);
          send(res,200,{reports,active});
        } else if (b.op==='observe') {
          const run=runs.get(b.id);
          if(!keys.includes(run?.key) || run.scope.op!=='scenario') throw Error('실행 중인 검증을 찾을 수 없습니다.');
          send(res,200,await require('./preview-takeover').observe(run,b));
        } else send(res,200,history.get(owner(keys,b.id),b.id));
        return true;
      }
      if (b.op === 'video' && /^[a-f0-9-]{36}$/.test(b.id)) {
        const bytes = await fs.readFile(path.join(videos, b.id + '.webm'));
        res.writeHead(200, { 'Content-Type': 'video/webm' });
        res.end(bytes);
      } else if (b.op === 'isolate') send(res, 200, await isolate(await workspace(hub, b)));
      else if (['open','scenario','replay'].includes(b.op)) {
        const automatic=b.op!=='open', replayOf=b.op==='replay' ? b.id : undefined;
        if (b.op==='scenario' && (b.install || !b.term || b.project || b.sid || b.candidate)) throw Error('실행 중인 터미널의 작업 폴더를 선택하세요.');
        const root = await workspace(hub,b);
        const keys=keysFor(root,b);
        let actions=[];
        if(b.op==='replay'){
          const recipe=history.replay(owner(keys,b.id),b);
          if([...runs.values()].some(r=>r?.replayOf===replayOf))throw Error('재검증 중입니다.');
          actions=recipe.actions;
          b={...b,...recipe,op:'scenario',install:false};
        } else if(automatic) actions=validate(b);
        if (runs.size >= 4) throw Error('사용 중인 미리보기를 먼저 종료하세요.');
        const id = randomUUID();
        runs.set(id,{replayOf,busy:true});
        let run;
        try {
          if (b.dynamic && b.candidate) throw Error('후보 비교에서는 HTML을 선택하세요.');
          require('./preview-browser').chromiumEngine();
          if (b.dynamic === true && b.install === true) await require('./preview-install')(root);
          let entry=b.entry;
          if(!entry && b.dynamic===true){
            const plan=await require('./preview-plan').plan(root);
            if(!plan.dynamic)throw Error('Node 요청 처리 파일을 확인하세요.');
            entry=plan.entry;
          }
          run = await openPreview(root,entry || 'index.html',b.record ? videos : null,b.dynamic===true,automatic);
          Object.assign(run, { id,replayOf,key:keys[0],scope:b,actions,pauseRequested:automatic && b.pause===true,busy:automatic,readOnly:!!b.candidate });
          runs.set(id, run);
          if (automatic) {
            try { send(res,200,await scenario(run,history,videos)); }
            finally { runs.delete(id); run=null; }
            return true;
          }
          send(res, 200, { id, port: new URL(run.site.origin).port, ...await control(run, { op: 'frame' }) });
        } catch (error) { runs.delete(id); await run?.close(); throw error; }
      } else {
        const run = runs.get(b.id);
        if (!run || run.busy) throw Error('미리보기가 종료되었거나 동작 중입니다.');
        run.busy = true;
        try {
          if (b.op === 'close') {
            runs.delete(b.id);
            await run.close(path.join(videos, b.id + '.webm'));
            history.video(run);
            send(res, 200, { video: !!run.video });
          } else {
            if ((b.op==='apply' || b.op==='check' && run.site.dynamic) && await workspace(hub, run.scope)!==run.site.root) throw Error('작업 폴더가 변경됐습니다.');
            const result=await control(run,b);
            if (b.op==='check' && run.scope.keep===true) result.report=history.save(run,result.results);
            send(res,200,result);
          }
        } finally { run.busy = false; }
      }
    } catch (error) {
      send(res, 409, { error: error.cmd ? 'Git 저장소와 현재 브랜치를 확인하세요.' : error.message.split('\n')[0].slice(0, 240) });
    }
    return true;
  };
};
