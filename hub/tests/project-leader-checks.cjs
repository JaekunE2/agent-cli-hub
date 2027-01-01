'use strict';
module.exports=async({page,leader,send,p,a},editor)=>{
  const first=(await leader()).turns[0];
  const edit={id:first.proposalIds[0],title:'Must not persist',detail:'invalid'};
  const body={projectId:p.id,id:first.id,planRevision:first.planRevision,version:'',decision:'edit'};
  const expectInvalid=/1~12개/,duplicate=/중복된/;
  const cases=[
    [['Check results','Check results'],duplicate],
    [['  Check results','Check results \ufeff'],duplicate],
    [[''],expectInvalid],
    [['one','  ','two'],expectInvalid],
    [['🙂'.repeat(120)+'x'],expectInvalid],
    [Array.from({length:13},(_,i)=>'Check '+i),expectInvalid],
  ];
  let submitted=0;
  const count=r=>{if(new URL(r.url()).pathname==='/api/projects/leader'&&r.method()==='POST')submitted++};
  page.on('request',count);
  const field=editor.locator('[name=checks]');
  for(const [checks,error] of cases){
    await field.fill(checks.join('\n'));
    await editor.getByText('수정 저장').click();
    a.ok(await field.evaluate(el=>document.activeElement===el));
    a.match(await editor.getByRole('status').innerText(),error);
    a.equal(submitted,0);
  }
  page.off('request',count);
  const invalid=[undefined,null,[],[123],'one',['a\nb'],['a\rb']];
  for(const [checks,error] of [...cases,...invalid.map(value=>[value,expectInvalid])]){
    const r=await send('/leader',{...body,edit:{...edit,checks}},'POST',400);
    a.match(r.error,error);
  }
  const saved=(await leader()).turns[0];
  for(const key of ['planRevision','proposals','details','proposalChecks','proposalAfter'])a.deepEqual(saved[key],first[key]);
  console.log('PASS invalid checks blocked in editor and API, unchanged plan');
};
