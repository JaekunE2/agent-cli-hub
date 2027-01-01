'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({page,chat,writes,repo,git,head,hit,en})=>{
  await hit(page.locator('[data-structured-verify]'));
  await hit(page.getByText(en?'Start on a separate branch':'독립 브랜치에서 새 작업',{exact:true}));
  const created=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/structured-chat',
    {timeout:20000});
  await hit(page.locator('.hub-confirm [value=ok]'));
  const response=await created;
  a.equal(response.status(),201);
  const result=await response.json();
  a.equal(writes.length,1);
  const [sent]=writes;
  a.equal(sent.action,'create');
  a.equal(sent.agent,chat.agent);
  a.equal(sent.serverId,chat.serverId);
  a.equal(sent.account,chat.account);
  a.notEqual(sent.cwd,chat.cwd);
  a.notEqual(result.id,chat.id);
  a.equal(path.relative(repo,sent.cwd).split(path.sep)[0],'.hub-worktrees');
  a.equal(path.basename(sent.cwd),'web');
  a.match(fs.readFileSync(path.join(sent.cwd,'index.html'),'utf8'),/original/);
  a.equal(git('rev-parse','HEAD'),head);
  await page.waitForFunction(id=>state.sel.kind==='structured'&&state.sel.id===id,result.id);
};
