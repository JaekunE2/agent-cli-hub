'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),vm=require('node:vm');
const source=fs.readFileSync('hub/public/chat-ui.js','utf8');
const begin=source.indexOf('function terminalEventsHTML(');
const end=source.indexOf('d.messages.forEach(',begin);
a(begin>0&&end>begin);
const context={openTokenIds:new Set(),isEnUI:()=>false,uiLocale:()=>'ko-KR',
  esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')};
const render=vm.runInNewContext('let timeFormat;'+source.slice(begin,end)+'\nterminalEventsHTML',context);
const rows=[{at:1000,text:'<img src=x onerror=alert(1)>'+'x'.repeat(170),textEn:'Changed model'}];
a.equal(render([],2),'');
a.equal(render(null,2),'');
a(!render(rows,2).includes('<img'));
context.openTokenIds.add('terminal-2');
a.match(render(rows,2),/ open>/);
context.openTokenIds.clear();
async function run(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    for(const width of [360,1280]){
      const page=await browser.newPage({viewport:{width,height:670}});
      page.setDefaultTimeout(4500);
      await page.route('**/*',route=>route.abort());
      const styles=['styles.css','components.css'].map(n=>fs.readFileSync('hub/public/'+n,'utf8')).join('\n');
      await page.setContent('<style>'+styles+'</style><div class="msg user"><div class="msg-details-strip">'+render(rows,2)+'</div></div>');
      await page.keyboard.press('Tab');a.equal(await page.evaluate(()=>document.activeElement.tagName),'SUMMARY');
      await page.keyboard.press('Enter');a(await page.locator('details').evaluate(d=>d.open));
      a(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
      await page.keyboard.press('Space');a(!(await page.locator('details').evaluate(d=>d.open)));
      await page.close();
    }
    console.log('PASS isolated terminal event expand, keyboard, escaping, narrow and desktop widths');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

