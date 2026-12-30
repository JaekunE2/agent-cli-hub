'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
exports.setup=(dir,cfg)=>{
  const data=dir+'/data/plugins/hub-cleanup';
  fs.mkdirSync(dir+'/plugins/hub-cleanup',{recursive:true});
  fs.copyFileSync('hub/plugins/hub-cleanup/ui.js',dir+'/plugins/hub-cleanup/ui.js');
  cfg.hubCleanup={rules:[{name:'fixture',type:'old_files',days:25}],protect_ext:['.keep'],python:'not-runtime-here'};
  fs.mkdirSync(data+'/reports',{recursive:true});
  const report=data+'/reports/demo.json',reportMd=data+'/reports/demo.md';
  fs.writeFileSync(report,JSON.stringify([{size:1},{size:2}]));
  fs.writeFileSync(reportMd,'# synthetic');
  fs.writeFileSync(data+'/state.json',JSON.stringify({
    last:{report,safe:{reportMd}},pending:[{kind:'cleanup-confirm',id:'approval',payload:{reportMd}}],history:[]
  }));
};
exports.run=async({base,api,dir,key})=>{
  const page=await fetch(base+'/',{headers:{'x-token':key}});
  a.match(await page.text(),/plugins\/hub-cleanup\/ui\.js/);
  const summary=await api(null,200,{},{} ,'cleanup');
  a.equal(summary.settings.rules[0].days,25);
  a.deepEqual(summary.settings.protectExt,['.keep']);
  a.equal(summary.top[0].size,2);
  a.equal(summary.last.safe.reportMd,'demo.md');
  a.equal(summary.pending[0].reportMd,'demo.md');
  a.equal(JSON.stringify(summary).includes(dir),false);
  a.equal((await api(null,200,{},{} ,'overview')).pluginState.hubCleanup.pending,1);
  const report=q=>api(null,400,{name:q},{},'cleanup/report');
  await report('../demo.md');await report('other.js');await report('.hidden/file.md');
  a.equal((await api(null,200,{name:'demo.md'},{},'cleanup/report')).text,'# synthetic');
  await api(null,403,{}, {'x-real-ip':'192.0.2.1'},'cleanup');
  const path=dir+'/data/plugins/hub-cleanup/state.json',before=fs.readFileSync(path);
  for(const op of ['settings','run','restore','approve','archive/run','archive/restore'])
    await api({id:'approval',approve:true},403,{},{} ,'cleanup/'+op);
  a.deepEqual(fs.readFileSync(path),before);
  console.log('PASS cleanup report, state and side-instance denial. No cleanup process launched');
};
