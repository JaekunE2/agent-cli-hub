'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createSessionRoutes } = require('../routes-sessions');
const { createWorkspaceExecution } = require('../workspace-execution');
const { createWorkspaceContexts } = require('../workspace-contexts');
const { PTY_KEYS } = require('../immediate-send');

module.exports = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-console-test-'));
  const dir = path.join(root, 'sessions');
  fs.mkdirSync(dir);
  const sid = 'aaaaaaaa-bbbb-cccc-dddd-000000000003';
  const owner = (sessionId = sid, startedAt = 200) =>
    fs.writeFileSync(path.join(dir, '55.json'), JSON.stringify({pid:55, sessionId, startedAt}));
  owner();
  const actions = [];
  const hub = {
    PTY_KEYS, baseDir:root, claudeDir:root, terms:new Map(), projects:{hidden:()=>new Set()},
    config:{}, index:new Map(), consoleInputAt:new Map(), pidAlive:pid=>pid===55,
    consoleSubmitDelay:()=>0, waitFor:async fn=>fn(), sleep:async()=>{},
    validSessionId:Boolean, agentOf:t=>t.agent, termSessionId:t=>t.sid,
    async helperCall(q, check) {
      if (q.op==='read') return {ok:true, lines:['shell> '], title:'same'};
      if (q.op==='list') return {ok:true, consoles:[{id:44,pids:[44,55]}]};
      if (q.op!=='send') throw Error(q.op);
      check?.();
      actions.push(q);
      return {ok:true};
    },
  };
  const store = createWorkspaceContexts(path.join(root,'store.json'));
  const make = () => createSessionRoutes(hub, store);
  const routes = make();
  hub.workspaceExecution = createWorkspaceExecution(store, routes.folderSession);
  async function request(input, endpoint='/api/console/send', instance=routes) {
    let output;
    const url=new URL(endpoint,'http://localhost');
    await instance.handleSessionRoutes(url.pathname, url, {method:'POST'}, null, async()=>input,
      (_,status,row)=>{ output={status,...row}; }, ()=>true);
    return output;
  }
  const body = {pid:44,text:'a draft',submit:true,deliveryId:'receipt-test-aaaaaaaaaa',
    expectedSessionId:sid,expectedConsolePid:55,expectedStartedAt:200,expectedWindowId:'111'};
  return {root,hub,sid,owner,actions,body,make,request,
    close:()=>fs.rmSync(root,{recursive:true,force:true})};
};
