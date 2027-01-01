'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./phase-fixture.cjs')(dir=>{
  const {id,cli}=require('../../scripts/native-history-data.cjs')(dir,true);
  const source=fs.readFileSync(cli,'utf8');
  const files=[1,2,3].map(i=>{
    const file=cli.replace(id(1),id(i));
    fs.writeFileSync(file,source.replace('작업 요청','삭제 확인용 대화 '+i));
    return {id:id(i),file};
  });
  return files;
},async({data,open,server})=>{
  for(const [i,width] of [1280,390].entries()){
    const target=data[i],posts=[];
    const p=await open(width,page=>page.on('request',r=>{
      if(new URL(r.url()).pathname==='/api/recent/hide')posts.push(r.postDataJSON().id);
    }),width===390);
    const menu=async()=>{if(width===390)await p.click('#btnMenu')};
    await menu();
    const row=p.locator('#side .srow[data-key="recent:'+target.id+'"]');
    const dialog=p.locator('dialog.hub-confirm');
    async function start(){
      await row.waitFor();
      if(width===390){
        await row.locator('[data-side-actions]').tap();
        await p.locator('.more-menu').getByText(/^기록 삭제/).click();
      }else{
        await row.hover();
        await row.locator('[data-hide-record]').click();
      }
      await dialog.waitFor();
      a.match(await dialog.textContent(),/원본 삭제.*복구할 수 없습니다/);
    }
    await start();
    await p.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    a.ok(fs.existsSync(target.file));
    a.deepEqual(posts,[]);
    await start();
    await dialog.locator('button[value=ok]').click();
    await row.waitFor({state:'detached'});
    a.deepEqual(posts,[target.id]);
    a.ok(!fs.existsSync(target.file)&&fs.existsSync(data[2].file));
    await p.reload();
    await p.waitForFunction(()=>booted&&state.recent.length);
    await menu();
    await p.locator('#side .srow[data-key="recent:'+data[2].id+'"]').waitFor();
    a.equal(await row.count(),0);
    const list=(await (await server.api('recent?fresh=1')).json()).sessions;
    a.ok(!list.some(x=>x.sessionId===target.id));
    console.log('PASS isolated delete, original warning, cancel, reload, sibling preserved',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
