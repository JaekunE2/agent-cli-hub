'use strict';
// Run the source test definitions against the installed module tree and its browser assets.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
process.env.ACH_LANG='ko';
const packaged=path.resolve(process.argv[2],'payload/hub/tests');
const req=createRequire(path.join(packaged,'test.cjs'));
const names=[
  'terminal-recovery','terminal-width',
  'account-prefs',
  'cli-adapters',
  'project-team-launch',
  'hub-error-mail',
  'hub-recovery',
  'pty-resync',
  'term-hibernation',
  'term-screen-cache',
  'term-interruption',
  'project-wake',
  'chat-work-result',
  'schedule-retry',
  'schedule-links',
  'schedule-link-backlog',
  'schedule-retry-api',
  'project-team',
  'project-team-recovery',
  'project-team-coordinate',
  'schedules',
  'project-ownership',
  'project-batch-merge',
  'project-baseline',
  'requests-plugin',
  'service-adapters','app-store-shared','chbook-activity','chbook-status',
  'chbook-forwarding','chbook-disconnect','chbook-reconnect',
  'project-wiki','project-wiki-pages','session-wiki','wiki-recovery','wiki-storage',
  'memory-wiki','memory-store','project-memory','project-memory-auto','project-memory-links',
  'shared-library','shared-recall','shared-curation','wiki-inspector',
];
const fixtures=new Set(['./memory-checks.cjs','./project-benchmark-repo.cjs','./project-benchmark-fixture.cjs','./schedule-link-fixture.cjs']);
function load(id){
  if(id==='../terminal-recovery')return (args,id)=>req('../../runtime/hub-native.node').codexRecovery(args,id||'');
  if(id==='node:fs/promises'){
    const io=req(id);
    return {...io,async readFile(file,opts){
      if(typeof file==='string'&&opts==='utf8'&&path.dirname(file)===path.resolve(packaged,'../public')){
        const src=req('../../runtime/hub-native.node').uiScript(path.basename(file));
        if(src!=null)return src;
      }
      return io.readFile(file,opts);
    }};
  }
  if(id.startsWith('../')&&require('./schedule-bindings.cjs').removed.includes(id.slice(3)+'.js'))
    return req('../schedule-fields');
  if(!fixtures.has(id))return req(id);
  return run(id);
}
function run(name){
  const file=path.resolve(__dirname,'../hub/tests',name);
  const mod={exports:{}};
  vm.compileFunction(fs.readFileSync(file,'utf8'),['require','module','__dirname','__filename'],
    {filename:file})(load,mod,packaged,file);
  return mod.exports;
}
for(const name of names)run(name+'.test.js');
