'use strict';
// Package only the adapter metadata and JS boundary. No bundled policy fallback.
function recovery({cli,rawArgs=[],sessionId='',model='',effort='',codexRecoveryArgs,cliModelEffortArgs}) {
  const me = typeof cliModelEffortArgs==='function' ? cliModelEffortArgs(cli,model,effort) : [];
  const args = cli==='codex' && typeof codexRecoveryArgs==='function' ? codexRecoveryArgs(rawArgs,sessionId) : rawArgs;
  return native.recoveryArgs(cli,args,sessionId || '',me);
}

function methods(id) {
  return {
    buildModelEffortArgs(model,effort) {
      return native.modelArgs(id,model || '',effort || '');
    },
    buildLaunchArgs({resume,fork,skipPermissions=true,model,effort}={}) {
      return native.launchArgs(id,resume || '',!!fork,!!skipPermissions,model || '',effort || '');
    },
    formatPaste(text,{nativeSlash=false}={}) {
      return native.bracketPaste(id,text.length,/[\n\t]/.test(text),!!nativeSlash)
        ? '\x1b[200~'+text+'\x1b[201~' : text;
    }
  };
}

module.exports = (file,source) => {
  source=source.replaceAll("require('./schedule-api-input')","require('./schedule-fields')");
  source=require('./pack-rules.cjs')(file,source);
  const load = "const native = require('../runtime/hub-native.node');";
  if (file==='hub/project-ownership.js') {
    const start=source.indexOf('function covers('),end=source.indexOf('const planRule');
    if(start<0||end<=start)throw Error('Unexpected ownership module');
    return source.slice(0,start)+load+
      'function covers(x,y){return native.pathCovers(key(x),key(y))}\n'+
      'function overlap(a,b){if(!a?.length||!b?.length)return;const i=native.firstOverlap(a.map(key),b.map(key));if(i!=null)return a[i]}\n'+
      source.slice(end);
  }
  if (file==='hub/pty-gateway.js') return require('node:fs').readFileSync(require.resolve('./pty-gateway.cjs'),'utf8');
  if (file==='hub/terminal-engine.js') return require('node:fs').readFileSync(require.resolve('./terminal-engine.cjs'),'utf8');
  const core = "require('../runtime/hub-native.node')";
  if(file==='hub/term-manager.js')return source.replace("require('./session-policy')",core);
  if(file==='hub/project-wake.js'||file==='hub/project-wake-target.js')
    return source.replace("require('./dispatch-policy')",core);
  if(file==='hub/server.js')return source.replace("require('./terminal-recovery')",
    "(args,id)=>"+core+".codexRecovery(args,id || '')");
  if(file==='hub/account-prefs.js')return source.replace("require('./recovery-args')",
    "((native)=>"+recovery.toString()+")("+core+")");
  if (!/^hub\/adapters\/(agy|claude|codex|cursor)\.js$/.test(file)) return source;
  const adapter = require('../'+file);
  const info = JSON.stringify(adapter);
  return "const native=require('../../runtime/hub-native.node');module.exports={..."+info+","+
    adapter.matchCommand.toString()+",...("+methods.toString()+")("+JSON.stringify(adapter.id)+")};";
};
