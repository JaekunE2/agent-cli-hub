'use strict';
window.projectImpact=function(view,cwd){
  const host=view.querySelector('[data-impact]');
  if(!host || !cwd)return;
  host.innerHTML='<details><summary>작업 영향과 회귀 검사</summary>'+
    '<form class="row" style="flex-wrap:wrap"><input style="min-width:0;flex:1" placeholder="분석할 파일 경로" aria-label="분석할 파일 경로">'+
    '<button type="submit" class="btn-sm">영향 확인</button></form>'+
    '<div class="ums">비우면 Git에서 추적하는 현재 변경 파일을 검사합니다.</div></details><div role="status"></div>';
  const form=host.querySelector('form'), status=host.lastElementChild;
  const result=document.createElement('div');
  form.parentElement.append(result);
  if(!view.matches('[data-smart-report]'))form.parentElement.open=true;
  async function inspect(e) {
    e?.preventDefault();
    const file=form.querySelector('input').value.trim();
    const btn=form.querySelector('button');
    if(btn.disabled)return;
    btn.disabled=true;
    status.textContent='영향 확인 중…';
    result.replaceChildren();
    try{
      const r=await api('/api/session/impact?'+new URLSearchParams({cwd,file}),{requireOk:true});
      if(!host.isConnected)return;
      if(!r.git){status.textContent='Git 작업 폴더에서 사용할 수 있습니다.';return;}
      status.textContent=r.check==null?'변경 검사 미확인':r.check.length?'충돌 표시·공백 오류 · '+r.check.length:
        r.files.length?'Git 변경 검사 · 충돌 표시와 공백 오류 없음':'추적 중인 파일 변경 없음';
      const lines=[...(r.check||[])];
      if(r.regression) {
        const {checked,errors,skipped}=r.regression;
        status.textContent+=' · JS/JSON 구문 검사 '+checked+'건 · 실패 '+errors.length+'건 · 건너뜀 '+skipped+'건';
        lines.push(...errors);
        if(errors.length||r.check?.length)form.parentElement.open=true;
      }
      if(!r.refs) lines.push('참조 확인 실패');
      else {
        lines.push('파일명 참조 기준 영향 후보 · '+r.refs.length+(r.more?' · 일부만 표시':''));
        for(const f of r.refs) lines.push((/test|spec/i.test(f)?'관련 테스트 · ':'')+f);
      }
      for(const text of lines){
        const item=document.createElement('div');
        item.textContent=text;result.append(item);
      }
    }catch{status.textContent='영향 확인 실패';}finally{btn.disabled=false;}
  }
  form.onsubmit=inspect;
  inspect();
};
