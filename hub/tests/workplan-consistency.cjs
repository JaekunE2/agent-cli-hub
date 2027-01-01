'use strict';
const a=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const folder=path.resolve(__dirname,'../../docs/workplan');
const doc=name=>fs.readFileSync(path.join(folder,name+'.md'),'utf8');
const js=fs.readFileSync(path.join(folder,'plan-state.js'),'utf8');
const p=JSON.parse(js.slice(js.indexOf('{'),js.lastIndexOf('}')+1));
a.equal(p.meta.branch,'dev_rust');
a.equal(p.items.length,p.meta.totalItems);
a.equal(p.items.filter(r=>r.wave!=='TBD').length,p.meta.activeItems);
a.equal(p.meta.totalItems-p.meta.activeItems,p.meta.deferredItems);
a.deepEqual(p.items.map(r=>r.id).sort((a,b)=>a-b),Array.from({length:83},(_,i)=>i+1));
const passed=p.items.filter(r=>r.status==='verified_pass');
for(const r of passed){
  const why='#'+r.id+' '+r.title;
  a.equal(r.progress,100,why);
  a.ok(r.workLog.length&&r.verifications.length&&r.checks.length,why);
  a.ok(r.checks.every((_,i)=>r.checksDone[i]===true),why);
  a.ok(r.verifications.every((_,i)=>r.verState[i]==='pass'),why);
}
const src=doc('MASTER_WORKPLAN').replaceAll('**','').replaceAll('`','');
const rows=[...src.matchAll(/^\|\s*([A-Z]\d+)\s*\|[^\n]+?\|\s*(Adopt|Adapt|Skip|Defer)\s*\|\s*([^|]+)\|/gm)];
a.equal(rows.length,71);
a.equal(new Set(rows.map(r=>r[1])).size,p.meta.omhTotal);
a.equal(p.omhTasks.length,12);
a.deepEqual(rows.map(r=>r[1]+' '+r[2].toLowerCase()).sort(),
  p.omhScreening.map(r=>r.id+' '+r.decision).sort());
const selected=r=>r.decision.startsWith('ad');
const chosen=rows.filter(m=>m[2].startsWith('Ad')).map(m=>m[1]+' '+m[3].trim()).sort();
a.equal(chosen.length,32);
a.deepEqual(chosen,p.omhScreening.filter(selected).map(r=>r.id+' '+r.taskGroup).sort());
a.deepEqual(chosen,p.omhTasks.flatMap(r=>r.omhIds.map(id=>id+' '+r.id)).sort());
const groups=[...src.matchAll(/^\| OMH-(\d\d) \| ([A-Z0-9, ]+) \|/gm)];
a.deepEqual(chosen,groups.flatMap(m=>m[2].split(', ').map(s=>s+' OMH-'+m[1])).sort());
const proof=['HERMES_EVIDENCE','HERMES_EVIDENCE_07_12'].flatMap(name=>
  [...doc(name).matchAll(/^\| (\d\d) \| ([A-Z0-9 ]+) \|/gm)].flatMap(m=>m[2].split(' ').map(s=>s+' OMH-'+m[1])));
a.deepEqual(chosen,proof.sort());
require('./workplan-browser-coverage.cjs');
console.log('Tracker consistent:',passed.length,'verified rows of',p.items.length,
  '| Hermes decisions',rows.length,'| mapped',chosen.length,'in',groups.length,'groups');
