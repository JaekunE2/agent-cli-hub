'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

module.exports=async({page,send,create,state,check,width})=>{
  a.equal(process.env.CCD_TEST_REGISTERED_APPCONTAINER,'1');
  a.ok(path.basename(path.dirname(create.cwd)).startsWith('hub-phase-'));
  const panel=page.locator('[data-local-sandbox]');
  const toggle=async enabled=>{
    await page.evaluate(()=>openSandboxDialog(document.body,''));
    await panel.locator('[data-omh-optin] > summary').press('Enter');
    const flag=panel.locator('[data-omh-key=windowsAclSandbox]');
    await panel.locator('[data-omh-status]').filter({hasText:'설정을 불러왔습니다'}).waitFor();
    a.equal(await flag.isChecked(),!enabled);
    await flag.press('Space');
    await panel.locator('[data-omh-badge=windowsAclSandbox]').filter({hasText:enabled?'켜짐':'꺼짐'}).waitFor();
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
  };
  const cwd=fs.mkdtempSync(path.join(create.cwd,'approved-'));
  const file=path.join(cwd,'note.txt');
  fs.writeFileSync(file,'original');
  fs.writeFileSync(path.join(cwd,'read.cjs'),[
    "const fs=require('node:fs'),path=require('node:path');",
    "if(!process.env.TEMP.startsWith(process.cwd()+path.sep))process.exit(2);",
    "console.log(fs.readFileSync(process.argv[2],'utf8'));",
    "fs.writeFileSync(process.argv[2],'private');",
    "console.log(fs.readFileSync(process.argv[2],'utf8'));"
  ].join('\n'));
  await toggle(true);
  try{
    const {id}=await send({...create,cwd},201);
    const {settingsRevision}=await send({...create,cwd,id,action:'configure',revision:0,allowHostCommands:true},200);
    const args=['--preserve-symlinks-main','read.cjs','note.txt'];
    const text='tool:|run_command|'+JSON.stringify({command:process.execPath,args});
    await send({id,action:'send',text,settingsRevision,revision:0},202);
    await page.evaluate(id=>select({kind:'structured',id}),id);
    const prompt=page.locator('[data-structured-prompt]');
    await prompt.waitFor();
    a.match(await prompt.innerText(),/AppContainer[\s\S]*read\.cjs[\s\S]*note\.txt/);
    await check('[data-structured-prompt]');
    const permit=prompt.getByRole('button',{name:'이번만 실행'});
    const response=page.waitForResponse(r=>r.url().includes('/api/structured-chat')&&
      r.request().method()==='POST'&&r.request().postDataJSON()?.action==='answer');
    if(width===390)await permit.tap();
    else await permit.press('Enter');
    const reply=await response;
    a.equal(reply.status(),200);
    a.equal(reply.request().postDataJSON().value,'allow-once');
    await prompt.waitFor({state:'hidden'});
    await page.getByText('read complete',{exact:true}).first().waitFor();
    const out=JSON.parse(state.calls.at(-1).messages.at(-1).content);
    a.equal(out.exitCode,0);
    a.match(out.stdout,/original\s+private/);
    a.equal(fs.readFileSync(file,'utf8'),'original');
    console.log('PASS',width,'AppContainer approval, private edit, source preserved');
  }finally{await toggle(false)}
};
