'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
module.exports=async (run,widths=[360,1280])=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of widths) {
      const p=await b.newPage({viewport:{width,height:820},isMobile:width<700,hasTouch:width<700});
      p.setDefaultTimeout(5000);
      const errors=[],writes=[],holds=[];
      let timer;
      p.on('pageerror',e=>errors.push(e.message));
      const hold=()=>{const g=Promise.withResolvers();holds.push(g);return g};
      const root='D:\\demo',files=['a.js','b.js'];
      const hooks={};
      await p.route('**/api/code/**',async r=>{
        const req=r.request(),u=new URL(req.url()),name=u.pathname.split('/').pop();
        const post=req.method()==='POST',body=post?req.postDataJSON():Object.fromEntries(u.searchParams);
        const key=body.path;
        const send=(data,status=200)=>r.fulfill({status,json:{ok:status===200,root,...data}});
        if (post) writes.push(body);
        const hook=hooks[post?'write':name];
        if (hook) return hook({r,key,body,send,name});
        if (name==='tree')return send({items:files.map(path=>({kind:'file',path,name:path}))});
        return send({path:key,abs:root+'\\'+key,content:'old\r\n'+key,hash:post?'v'+writes.length:'v0',mtimeMs:10});
      });
      try {
        await p.goto(app.url+'/?open=t:2&tab=chat');
        await p.waitForFunction(()=>booted&&state.sel.id==='2');
        const ta=p.locator('[data-cw-ta]');
        const edit=value=>ta.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},value);
        const save=()=>ta.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true})));
        const open=async(path='a.js')=>{
          await p.evaluate(async({root,path})=>{
            window.editor??=HUB_CODE.open({cwd:root});
            await editor.openFile(path);
          },{root,path});
        };
        await Promise.race([
          run({p,ta,edit,save,open,hooks,writes,hold,width,root}),
          new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Editor scenario timed out')),20000)})
        ]);
        assert.deepEqual(errors,[]);
        console.log('PASS editor',width);
      } finally {
        clearTimeout(timer);
        for(const g of holds)g.resolve();
        await p.close();
      }
    }
  }finally{await b.close();await app.close()}
};
