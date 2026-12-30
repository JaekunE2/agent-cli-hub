'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async apps=>{
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block'}),urls=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{urls.push(r.request().url());return r.abort()});
    await p.setContent('<main id="view"></main>');
    await p.evaluate(apps=>Object.assign(window,{
      state:{webApps:true},HUB_RELAY_NATIVE:true,HUB_NATIVE_WEB_APPS:true,HUB_RELAY_READONLY:false,
      HubPlugins:{register(){}},renderSide(){},api:async()=>({apps}),esc:x=>String(x||''),
    })&&true,apps);
    await p.addScriptTag({path:'hub/plugins/web-apps/ui.js'});
    const part=(src,a,b)=>{
      const s=fs.readFileSync('hub/public/'+src+'.js','utf8');
      return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
    };
    await p.addScriptTag({content:part('app-core','window.hubWebAppUnavailable =','if (!window.QUICK_TUNNEL && TOKEN')+
      part('app-core','window.hubLocalProxyUrl =','function fireTermDoneNotice')+
      part('apps-ui','  function proxiedAppUrl','  async function liveAppDataUrl')+
      part('apps-ui','  async function renderViewTab','  async function renderDataTab')});
    await p.evaluate(()=>hubLoadWebApps());
    const url=apps[0].remoteUrl;
    for(const width of [360,1280])for(const deny of [false,true]){
      await p.setViewportSize({width,height:800});
      const values=await p.evaluate(async flag=>{
        window.HUB_RELAY_READONLY=flag;
        const app={id:'demo',name:'Demo',type:'url'};
        const box=document.querySelector('main');
        await renderViewTab(app,box);
        const f=box.querySelector('iframe');
        return [hubAppFrameUrl(app),hubLocalProxyUrl('http://localhost:16010/deep?token=private'),
          hubLocalProxyUrl('http://127.0.0.1:7779/'),hubAppFrameUrl({id:'bad',url:'http://localhost:16010'}),
          f?.src||'',f?.referrerPolicy||'',f?.hasAttribute('credentialless')||false];
      },deny);
      a.deepEqual(values,deny?['','','','','','',false]:[url,url,'','',url,'no-referrer',true]);
    }
    await require('./native-plugins-click.cjs')(p,url);
    a.deepEqual(errors,[]);
    a.ok(urls.every(v=>v===url));
  }finally{await browser.close()}
};
