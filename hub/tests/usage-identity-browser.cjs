'use strict';
const a=require('node:assert/strict'),{setup,rows,identity}=require('./usage-identity-fixture.cjs');
require('./phase-fixture.cjs')(()=>{},async({open})=>{
  for(const width of [1280,390]){
    const touch=width===390,p=await open(width,setup,touch);
    const use=node=>touch?node.tap():node.press('Enter');
    const fit=async node=>a.ok(await node.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
      document.documentElement.scrollWidth<=innerWidth+1),'Usage overflow '+width);
    await p.evaluate(async()=>{
      state.features.agy=false;
      state.agyQuota={};
      await refreshUsage(false,true);
      await select({kind:'usage'});
    });
    const rings=p.locator('.uring-item[data-usage-card]');
    await rings.first().waitFor();
    const detail=p.locator('.drw-panel').filter({has:p.locator('[data-usage-meters]')});
    for(const legacy of [false,true]){
      if(legacy){
        await use(p.locator('#uMore'));
        await use(p.getByRole('menuitem',{name:/기존 카드 전체 보기|Show all existing cards/i}));
        await p.locator('.ucard[data-usage-provider]').first().waitFor();
      }
      const cards=legacy?p.locator('.ucard[data-usage-provider]'):rings;
      const filter=k=>touch?p.selectOption('#uFilter',k):use(p.locator('[data-ufilt='+k+']'));
      await filter('codex');
      a.equal(await cards.count(),4);
      a.equal(await p.locator('[data-ufilt=codex] .seg-cnt').textContent(),'4');
      await filter('all');
      a.equal(await cards.count(),rows.length);
      await fit(p.locator('.usage-page'));
      for(const [kind,name,plan,left] of rows){
        const scope=legacy?'.ucard[data-usage-provider='+kind+']':
          '.uring-grp[data-provider='+kind+'] .uring-item';
        const row=p.locator(scope).filter({hasText:left+'%'});
        a.equal(await row.count(),1,kind+' '+name+' '+plan+' '+left);
        a.ok(await row.isVisible());
        await identity(row,name,plan);
        await fit(row);
        await fit(row.locator(legacy?'.uh':'.uring-title'));
        await use(legacy?row.locator('.usage-open'):row);
        await detail.waitFor();
        await identity(detail,name,plan);
        a.ok((await detail.locator('[data-usage-meters]').innerText()).includes(left+'%'));
        await fit(detail.locator('.drw-body'));
        await p.keyboard.press('Escape');
        await detail.waitFor({state:'detached'});
      }
    }
    await p.close();
    console.log('PASS usage identities, plans, dedupe, provider-specific detail',width);
  }
}).catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
