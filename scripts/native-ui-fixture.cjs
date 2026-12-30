'use strict';
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve('hub');
const source=fs.readFileSync('hub/server.js','utf8').split('const STATIC = {')[1].split('};')[0];
const routes=Object.fromEntries([...source.matchAll(/'([^']+)'\s*:\s*'([^']+)'/g)].map(([,u,f])=>[u,f]));
routes['/']='public/index.html';
for(const key of ['app.js','calendar.js','icon.svg','manifest.json','sw.js'])routes['/'+key]='public/'+key;
const mobile=require('../hub/plugins/mobile-web/plugin.json');
const plugins=new Map(mobile.scripts.map(file=>{
  const rel='plugins/mobile-web/'+file;
  routes['/'+rel]=rel;
  return ['/'+rel,path.join(root,rel)];
}));
const tags=[...plugins.keys()].map(url=>'<script src="'+url+'"></script>').join('\n');
const i18n={language:()=>'ko',forFile:()=>null};
module.exports=(dir,seed=true)=>{
  // Startup uses the native renderer directly. Only parity checks need a reference bundle.
  const revision=seed?require('../hub/ui-bundle').buildBundle(root,routes,i18n,tags,null,plugins).revision:undefined;
  for(const file of [...Object.values(routes),'plugins/mobile-web/sw.js','plugins/mobile-web/push-worker.js']){
    const dest=path.join(dir,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,file),dest);
  }
  fs.mkdirSync(path.join(dir,'data'));
  if(!seed){
    fs.mkdirSync(path.join(dir,'i18n'));
    fs.copyFileSync(path.join(root,'i18n/en.json'),path.join(dir,'i18n/en.json'));
  }
  if(seed)fs.writeFileSync(path.join(dir,'data/ui-prefs.json'),JSON.stringify({
    layoutSavedAt:11,desktopLayout:{'ach-side-width':'300','ach-font':'</script>'}
  }));
  return {revision,routes};
};
