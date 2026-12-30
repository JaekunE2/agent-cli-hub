'use strict';
module.exports=(file,src)=>{
  const load="const core=require('../runtime/hub-native.node');";
  const nested="const core=require('../../runtime/hub-native.node');";
  function replace(from,to,body){
    const start=src.indexOf(from),end=src.indexOf(to,start+1);
    if(start<0||end<0)throw Error('Unexpected module structure: '+file);
    return src.slice(0,start)+body+'\n'+src.slice(end);
  }
  if(file==='hub/routes-sessions.js')
    src=src.replace("require('./terminal-stream-receipts')()",`(${require('./input-receipts-bridge.cjs')})(require('../runtime/hub-native.node'))`);
  if(['hub/routes-sessions.js','hub/routes-projects.js','hub/routes-git-review.js'].includes(file))
    src=src.replace("require('./remote-rows')()",`(${require('./remote-rows-bridge.cjs')})(require('../runtime/hub-native.node'))`);
  if(['hub/server.js','hub/routes-sessions.js','hub/project-leader.js','hub/routes-projects.js'].includes(file))
    src=require('./alert-bindings.cjs')(file,src);
  if(file==='hub/server.js'){
    const stream=`(${require('./terminal-stream-bridge.cjs')})(require('../runtime/hub-native.node'))`;
    src=replace("    if (url.searchParams.get('answer') === '1') return require('./terminal-answer')",
      "    const relay = isRelayReq(req);",`    const answerOnly=url.searchParams.get('answer')==='1';
    if((answerOnly||url.searchParams.get('preview')==='1')&&${stream}(hub,t,ws,url,answerOnly))return;`);
  }
  if(file==='hub/server.js')src=src.replace("require('./schedule-context')","require('./schedule-fields')");
  if(file==='hub/server.js')src=src.replace("require('./schedule-account')","require('./schedule-fields').account");
  if(file==='hub/schedule-term-runner.js')src=src.replace("require('./schedule-delivery')","require('./schedule-fields').submit")
    .replace("require('./schedule-chat-runner')","require('./schedule-fields')");
  if(file==='hub/server.js')src=src.replace("require('./schedule-sources')","require('./schedule-fields').sources");
  if(['hub/project-candidates.js','hub/project-verification.js','hub/schedule-worker.js'].includes(file))
    src=src.replace("require('./schedule-result')","require('./schedule-fields')");
  if(file==='hub/apps.js')
    src=src.replace("require('./schedule-app-failure')","require('./schedule-fields')");
  if(['hub/apps.js','hub/routes-schedules.js'].includes(file))
    src=src.replace(/require\('\.\/schedule-app-(?:archive|storage)'\)/g,"require('./schedule-fields').archive");
  switch(file){
    case 'hub/apps.js':
      src=src.replace("require('./schedule-app-outputs')","require('./schedule-fields').outputs")
        .replace("verifiedPath(app, file)","verifiedPath(app, file, run.actionId)");
    case 'hub/routes-schedules.js':
      return src.replace("require('./schedule-api-view')","require('./schedule-fields')");
    case 'hub/artifact-reviews.js':
    case 'hub/schedule-worker.js':
      return src.replace("require('./schedule-store')","require('./schedule-fields')");
    case 'hub/schedule-fields.js':
    case 'hub/schedules.js':
      return require('./schedule-bindings.cjs').bind(file,src);
    case 'hub/term-manager.js':
      return replace("child=spawn(process.execPath, [path.join(baseDir, 'ptyhost.js')], {",
        'cwd: baseDir, detached:',"child=spawn(path.join(baseDir,'../runtime/ptyhost.exe'), [], {");
    case 'hub/term-cpu.js':
      return load+replace('const pct=Math.min','return rows.sort',`
        const pct=core.cpuPercent(x[1],y[1],elapsed,cores);
        if(pct!=null)rows.push({...t,pct});
      }`);
    case 'hub/memory-rank.js':
      return require('./memory-rank-bridge.cjs')(src);
    case 'hub/server.js':
      return replace("require('./ui-layout').seed(__dirname)", "}</script>",
        "require('../runtime/hub-native.node').layoutSeed(__dirname)");
    case 'hub/routes-workspace-prefs.js':
      return require('./receipt-bindings.cjs').prefs(replace("const cur = { ...previous };", "if (uiPrefsFile) {",`
        const merged=require('../runtime/hub-native.node').layoutMerge(JSON.stringify(previous),JSON.stringify(patch||{}));
        if(!merged)return previous;
        const cur=JSON.parse(merged);
      `));
    case 'hub/ui-bundle.js':
      return replace('const embedded = null;', '// The Windows build',
        load+'const embedded = core.uiScript;');
    case 'hub/codex-owner.js':
      return replace('function owner(hub,t)', 'hub.agentOf?.(t)',load+
        'function owner(hub,t){if(!ordinary(t)||!core.disconnectedOwner(t.pid===0,Number(t.startedAt),Number(t.lastOutputAt||0),Date.now())||');
    case 'hub/harness.js':
      return replace("const lib = (name) => require(libPath(name));","module.exports =",load+`
        const bundled=path.resolve(__dirname,'../research-harness');
        const registry=(${require('./research-bindings.cjs').toString()})(core,bundled);
        const lib=name=>name==='project'&&dir()===bundled?registry:require(libPath(name));`);
    case 'hub/research.js':
      return replace("const RG = require('./harness').lib('reviewgate');","const { serve: serveFile",load+`
        const harness=require('./harness'),location=harness.dir();
        const RG=location===path.resolve(__dirname,'../research-harness')?{
          applies:st=>core.reviewApplies(st?.config?.goal||''),
          evaluate:dir=>JSON.parse(core.reviewSummary(dir,location))
        }:harness.lib('reviewgate');`);
    case 'hub/account-switch.js': {
      const source=replace("const entry = path.join(USAGE_DIR, 'server.js');","if (!script && !fs.existsSync(entry))",`
        const bundled=!path.relative(USAGE_DIR,path.resolve(baseDir,'../ai-usage'));
        const entry=bundled?path.resolve(baseDir,'../runtime/ai-usage.exe'):path.join(USAGE_DIR,'server.js');
        const vbs=path.join(USAGE_DIR,'autostart','run-dashboard.vbs');
        const script=!bundled&&automatic&&fs.existsSync(vbs);`);
      const old="spawn(script?'wscript.exe':process.execPath,script?[vbs]:";
      if(!source.includes(old))throw Error('Unexpected usage launcher');
      return require('./usage-bindings.cjs')(source.replace(old,"spawn(bundled?entry:script?'wscript.exe':process.execPath,bundled?[]:script?[vbs]:"));
    }
    case 'hub/routes-system.js':
      return replace("if (p === '/api/usage/accounts') {","if (p === '/api/switch/candidates') {",`
        if(p==='/api/usage/accounts'){
          if(!['GET','POST'].includes(req.method)){send(res,405,{error:'Method not allowed'});return true;}
          const write=req.method==='POST';
          try{
            const input=write?JSON.stringify(await body(req)):undefined;
            const [status,data]=JSON.parse(await hub.usageClient.accounts(input));
            send(res,status,data);
          }catch{send(res,502,{error:'Usage request failed'});}
          finally{if(write)hub.clearUsageCache();}
          return true;
        }`);
    case 'hub/routes-sessions.js':
      return require('./receipt-bindings.cjs').overview(replace("fs.existsSync(path.join(hub.USAGE_DIR, 'server.js'))"," },",
        "fs.existsSync(path.relative(hub.USAGE_DIR,path.resolve(__dirname,'../ai-usage'))?path.join(hub.USAGE_DIR,'server.js'):path.resolve(__dirname,'../runtime/ai-usage.exe'))"));
    case 'hub/convert-kit/catalog.js':
      return nested+replace('const hits=list.filter','const start=Number',`
        const rows=list.map(t=>[t.id,t.category,t.title,t.name,...(t.extensions||t.keywords||[])].join(' '));
        const hits=core.catalogHits(rows,query).map(i=>list[i]);
      `);
    default:return src;
  }
};
