'use strict';
require('./phase-fixture.cjs')(()=>null,async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width,async page=>{
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.route('**/api/**',r=>{
        const req=r.request(),key=new URL(req.url()).pathname.slice(5);
        const json={'ui-prefs':{prefs:req.method()==='POST'?req.postDataJSON():{}},
          'system/update':{policy:'ask',preflight:{isGitRepo:true}},'operator':{enabled:false},'accounts':{accounts:[]},'vault':{ok:true},
          'remote/settings':{options:{},ips:[],urls:[],local:7777,vpn:'off',port:7780},
          'remote/quick':{},'remote-cli/hosts':{hosts:[]},'git/workspace':{ok:true},'apps':{apps:[{id:'sample',name:'샘플'}]},
          'apps-store/adapters':{sources:[]},'chbook/config':{},'code/search-settings':{},'project-memory':{bytes:0,notes:0},
          'local-llm/servers':{servers:[]},'delegation/config':{config:{mode:'confirm',allowedAgents:['codex']}}
        }[key];
        if(json||req.method()!=='GET'||/^(apps-store|hub-update|chbook|operator|system|sandbox|accounts|git|fs|vault|env|relay|diagnostics|integrity)\//.test(key))
          return r.fulfill({json:json||{ok:true}});
        return r.fallback();
      });
    },width===390);
    await p.locator('#hubSplash').waitFor({state:'detached'});
    const act=s=>width===390?p.locator(s).tap():p.locator(s).press('Enter');
    const enter=async id=>{
      await p.evaluate(()=>{select({kind:'home'});select({kind:'appearance'})});
      await act('[aria-controls=settings-sg'+id+']');
    };
    await p.evaluate(()=>{
      window.open=()=>null;
      Object.defineProperty(window,'Notification',{value:{permission:'denied',requestPermission:async()=>'denied'}});
      const pass=window.fetch;
      window.fetch=(s,o)=>{
        const url=new URL(s.url||s,location.href);
        if(url.origin!==location.origin)return Promise.reject(Error('external blocked'));
        if(window.failPath===url.pathname&&o?.method==='POST')return Promise.resolve(Response.json({error:'모의 저장 실패'},{status:422}));
        return pass(s,o);
      };
    });
    const expand=async id=>{
      const b='#sg'+id+' button';
      if(await p.getAttribute(b,'aria-expanded')==='false')await act(b);
    };
    const fail=path=>p.evaluate(s=>window.failPath=s,path);
    for(const section of ['failure','reopen','hook','operator','local','system','bridges','store','session']){
      await p.locator('.toast-close').evaluateAll(xs=>xs.forEach(x=>x.click()));
      await require('./astra-settings-extra-'+section+'.cjs')({p,act,enter,expand,fail});
      console.log('PASS extra',width,section);
    }
    await p.close();
  }
}).catch(e=>{console.error(e);process.exitCode=1});
