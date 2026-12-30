'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
async function run(){
  const browser=await require('../hub/node_modules/playwright').chromium.launch({headless:true,args:['--disable-gpu']});
  const dir=path.resolve(__dirname,'../hub/public');
  try{
    const p=await browser.newPage({serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.abort());
    p.setDefaultTimeout(3500);
    for(const file of ['styles','components','projects','mobile-layout']){
      await p.addStyleTag({path:path.join(dir,file+'.css')});
    }
    for(const mod of ['projects','project-forms'])await p.addScriptTag({path:path.join(dir,mod+'.js')});
    await p.evaluate(()=>{
      Object.assign(window,{esc:s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;'),
        state:{terms:[],sel:{}},calls:[],api:async(path,{body})=>{
          calls.push({path,body});
          return {removed:0}
        },refreshRecent(){},refreshOverview(){},refreshProjects(){},toast(){}});
    });
    for(const width of [360,1280]){
      await p.setViewportSize({width,height:640});
      const open=async(withTerms=false)=>p.evaluate(active=>{
        state.terms=active?[{projectTask:{projectId:'p'},exited:null}]:[];
        return removeProject({name:'<img>'+'X'.repeat(115),id:'p',revision:2,
          sessionIds:active?['s']:[],tasks:Array(active?200:0)});
      },withTerms);
      await open();
      const d=p.locator('dialog[open]');
      a.equal(await d.locator('img,input:checked').count(),0);
      a.equal(await d.locator('.dlg-foot [data-cancel]:focus').count(),1);
      await p.keyboard.press('Escape');
      await d.waitFor({state:'hidden'});
      await p.evaluate(()=>{state.projectCapabilities={stopProjectTerminals:false};});
      await open(true);
      a.equal(await d.locator('input').count(),0);
      a.match(await d.textContent(),/보호|protect/);
      await d.locator('.primary').click();
      await d.waitFor({state:'hidden'});
      a.equal(await p.evaluate(()=>calls.length),0);
      await p.evaluate(()=>{delete state.projectCapabilities;});
      await open(true);
      a.ok(await d.evaluate(x=>x.scrollWidth<=x.clientWidth));
      await d.locator('.primary').click();
      a.equal(await d.locator('[name=stopRunning]:invalid').count(),1);
      await d.locator('[name=stopRunning]').check();
      if(width===360)await d.locator('[name=deleteWiki]').check();
      await d.locator('.primary').click();
      await d.waitFor({state:'hidden'});
      a.deepEqual(await p.evaluate(()=>calls.pop()),{path:'/api/projects/remove',body:{
        id:'p',revision:2,stopRunning:true,deleteWiki:width===360,deleteConversations:false}});
      a.equal(await p.evaluate(()=>calls.length),0);
    }
    a.deepEqual(errors,[]);
    console.log('PASS project deletion at 360 and 1280, cancel, required stop, opt-in and escaped project name');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
