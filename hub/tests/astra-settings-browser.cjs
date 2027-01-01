'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const contrast=require('./theme-contrast.cjs');
const themes=['dark','black','matrix','neural','light'];
const dir='dist/qa/astra-settings';

require('./phase-fixture.cjs')(dir=>require('../../scripts/native-history-data.cjs')(dir,true).id(1),
async({open,data})=>{
  const failures=[];
  for(const width of [390,1280]){
    const touch=width===390;
    const p=await open(width,async page=>{
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.route('**/api/**',r=>{
        const req=r.request(),key=new URL(req.url()).pathname.slice(5);
        const json={
          'remote/settings':{options:{},ips:[],urls:[],local:7777,vpn:'off',port:7780},
          'remote/quick':{},'remote-cli/hosts':{hosts:[]},'git/workspace':{ok:true},
          'apps-store/adapters':{sources:[]},'chbook/config':{},'code/search-settings':{},
        }[key];
        if(json||req.method()!=='GET'||/^(apps-store|hub-update|chbook)\//.test(key))
          return r.fulfill({json:json||{ok:true}});
        return r.fallback();
      });
    },touch);
    await p.locator('#hubSplash').waitFor({state:'detached'});
    const act=s=>touch?p.locator(s).tap():p.locator(s).press('Enter');
    async function check(view,root,test){
      await p.locator('.toast-close').evaluateAll(bs=>bs.forEach(b=>b.click()));
      for(const theme of themes){
        await p.evaluate(t=>applyTheme(t),theme);
        assert.equal(await p.getAttribute('html','data-theme'),theme);
        await p.evaluate(()=>document.fonts.ready.then(()=>true));
        await p.waitForTimeout(250);
        const id=[width,view,theme].join('-');
        if(process.env.HUB_THEME_SHOTS==='1'){
          fs.mkdirSync(dir,{recursive:true});
          await p.screenshot({animations:'disabled',path:dir+'/'+id+'.png'});
        }
        const png=await p.screenshot({animations:'disabled',style:'* {-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}'});
        const {overflow,count,fail}=await p.evaluate(contrast,png.toString('base64'));
        const fits=await p.locator(root).evaluate(e=>e.scrollWidth<=e.clientWidth+1);
        if(overflow||!fits||!count||fail.length)failures.push({id,overflow,fits,fail});
        await test?.();
      }
    }
    for(const name of ['prefs','links','new','store','run']){
      await require('./astra-settings-'+name+'.cjs')({p,act,check,touch,id:data});
      console.log('PASS actions',width,name);
    }
    await p.close();
  }
  assert.deepEqual(failures,[]);
  console.log('PASS both widths, all five themes');
}).catch(e=>{console.error(e);process.exitCode=1});
