'use strict';
const a=require('node:assert/strict'),scenario=require('./memory-skills-fixture.cjs');
const {installed,empty}=require('./memory-skills-vault.cjs');
const ui=['로그인 화면 레이아웃 수정 후 테스트해줘',
  '로그인 화면 레이아웃을 수정했습니다. 데스크톱과 모바일 테스트를 모두 통과했습니다.'];
const build=['Rust 컴파일 오류 해결 후 빌드 검증해줘',
  'Rust 컴파일 오류를 수정하고 빌드 검증을 완료했습니다.'];
const screen='로그인 화면 레이아웃을 다시 점검해줘',compile='Rust 빌드 오류를 다시 검증해줘';

async function review({list,mode,turn,item,act,hint,dir,deny}){
  await turn(build);
  a.deepEqual((await list()).items,[]);
  empty(dir);
  const prior={op:'set',mode:'auto',revision:(await list()).revision};
  await deny(prior);
  a.equal((await list()).mode,'off');
  await mode('draft');
  await deny({...prior,confirmed:true});
  a.equal((await list()).mode,'draft');
  await turn(ui);
  const id=await item('draft');
  const {content}=await act('preview',{id});
  a.ok(content.includes('name: '+id));
  await deny({op:'install',id,revision:(await list()).revision});
  a.equal(await item('draft'),id);
  await hint(screen);
  empty(dir);
  await act('install',{id});
  a.equal(await item('active'),id);
  a.equal(installed(dir,id),content);
  await hint(screen,id);
  await hint(compile);
  console.log('PASS skills off, manual preview, confirmed Vault link and UI task recall');
}

async function dismiss({list,mode,turn,item,act,hint,dir,deny}){
  await mode('draft');
  await turn(ui);
  const id=await item('draft');
  await deny({op:'dismiss',id,revision:(await list()).revision});
  a.equal(await item('draft'),id);
  await act('dismiss',{id});
  a.deepEqual((await list()).items,[]);
  await turn(ui);
  await hint(screen);
  a.deepEqual((await list()).items,[]);
  await turn(build);
  a.notEqual(await item('draft'),id);
  empty(dir);
  console.log('PASS dismissal survives a repeated task without blocking a different skill');
}

async function automatic({mode,turn,item,hint,run,dir}){
  await mode('auto');
  await turn(build);
  const id=await item('active');
  const content=installed(dir,id);
  await hint(compile,id);
  await hint(screen);
  await turn(build);
  a.equal(await item('active'),id);
  a.equal(installed(dir,id),content);
  await run('auto',{enabled:false});
  await hint(compile);
  console.log('PASS auto install, Rust task recall, deduplication and memory opt-out');
}

(async()=>{
  for(const check of [review,dismiss,automatic,require('./memory-skills-rebind.cjs')])await scenario(check);
})().catch(e=>{console.error(e);process.exitCode=1});
