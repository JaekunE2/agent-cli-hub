const assert=require('node:assert/strict');
exports.folder=async p=>{
  const saved={};
  const items=['result.png','report.csv','code.js'].map(name=>({
    name,ext:name.split('.').pop(),path:'D:/demo/'+name,main:true,
    kind:name.endsWith('png')?'image':'text',mtime:Date.now(),size:42
  }));
  await p.route('**/api/upload?*',route=>{
    saved.bytes=route.request().postDataBuffer();
    return route.fulfill({json:{path:'D:/uploads/saved.webp'}});
  });
  await p.route('**/api/artifacts**',route=>{
    if(route.request().method()==='POST'){
      saved.pin=route.request().postDataJSON();
      items.push({...items[0],path:saved.pin.path,name:'saved.webp',ext:'webp'});
      return route.fulfill({json:{path:saved.pin.path}});
    }
    return route.fulfill({json:{items}});
  });
  await p.evaluate(()=>{
    state.sel={kind:'recent',id:'demo'};
    state.recent=[{sessionId:'demo',cwd:'D:/demo'}];
    renderArtifacts('demo',viewGen);
  });
  const menu=p.locator('.art-ctx-menu');
  for(const name of ['code.js','report.csv','result.png']){
    await p.locator('.acard').getByText(name,{exact:true}).click({button:'right'});
    await menu.waitFor();
    assert.equal(await menu.getByText('F_Converter',{exact:true}).count(),Number(name!=='code.js'));
    assert.equal(await menu.getByText('편집기로 열기',{exact:true}).count(),Number(name==='report.csv'));
    if(name==='result.png')await menu.getByText('F_Converter',{exact:true}).click();
    else if(name==='report.csv'){
      await p.evaluate(()=>{
        window.openOfficeSheet=(host,url,it)=>{host.textContent='editing '+it.name};
      });
      await menu.getByText('편집기로 열기',{exact:true}).click();
      await p.getByText('editing report.csv',{exact:true}).waitFor();
      await p.locator('#avClose').click();
    }else await p.keyboard.press('Escape');
  }
  return saved;
};
