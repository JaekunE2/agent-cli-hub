import {parseData,tree} from './structure.js';
import './tools.css';
export function open(host,data,ext,ready){
  host.className='work';
  host.innerHTML='<nav><input type="search" aria-label="문서 검색" placeholder="문서 검색"><button>다음 찾기</button><span role="status"></span></nav><div class="split"><textarea spellcheck="false" aria-label="원본 코드"></textarea><div class="surface data-tree"></div></div>';
  const input=host.querySelector('textarea'),view=host.querySelector('.surface');
  const query=host.querySelector('input'),status=host.querySelector('span');
  input.value=new TextDecoder('utf-8',{fatal:true}).decode(data);
  function render(){
    try{
      tree(view,parseData(input.value,ext));
      status.textContent=ext==='ipynb'?'저장된 코드와 텍스트 출력 · 실행 안 함':'구문 확인 완료';
      return true;
    }catch(e){
      view.replaceChildren();
      status.textContent='구문 확인 필요 · '+e.message.slice(0,120);
      return false;
    }
  }
  let timer;
  input.oninput=()=>{clearTimeout(timer);timer=setTimeout(render,350)};
  function find(){
    const term=query.value.toLowerCase(),text=input.value.toLowerCase();
    if(!term)return;
    let i=text.indexOf(term,input.selectionEnd);
    if(i<0)i=text.indexOf(term);
    if(i<0){status.textContent='검색 결과 없음';return}
    input.focus();
    input.setSelectionRange(i,i+term.length);
    input.scrollTop=Math.max(0,(text.slice(0,i).split('\n').length-3)*parseFloat(getComputedStyle(input).lineHeight));
  }
  host.querySelector('button').onclick=find;
  query.onkeydown=e=>{if(e.key==='Enter')find()};
  render();
  ready(type=>{
    if(type!=='draft'&&!render())throw {userMessage:'저장 전 구문 오류를 수정하세요.'};
    return new TextEncoder().encode(input.value);
  },'코드 편집 · 구조 미리보기');
}
