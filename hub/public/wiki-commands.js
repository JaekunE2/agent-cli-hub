// The first pair of braces marks the editable selection.
export const commands=[
 ['제목 1','# {제목}','h1','H1'],['제목 2','## {소제목}','h2','H2'],['제목 3','### {소제목}','h3','H3'],
 ['텍스트','{본문}','p','T'],['체크리스트','- [ ] {할 일}','p','☐'],
 ['목록','- {항목}','ul','•'],['번호 목록','1. {항목}','ol','1.'],
 ['인용문','> {인용문}','blockquote','❞'],['구분선','---','hr','―'],
 ['이미지','image','file','▧'],['동영상','video','file','▷'],['PDF','pdf','file','PDF'],['파일 첨부','file','file','＋'],
 ['표','| {항목} | 내용 |\n| --- | --- |\n| A | B |','table','▦'],
 ['토글','::토글 {제목} | 펼칠 내용','p','▸'],['콜아웃','::안내 {내용}','p','!'],
 ['카드','::카드 {제목} | 내용','p','▢'],['탭','::탭 {첫 탭} | 내용 | 두 번째 탭 | 내용','p','◫'],
 ['다단 레이아웃','::단 {왼쪽} | 오른쪽','p','Ⅱ'],['차트','::차트 {A} 30 | B 70','p','▥'],
 ['코드','```\n{코드}\n```','pre','<>'],['JSON','```json\n{{"key": "value"}}\n```','pre','{}'],
 ['Mermaid 다이어그램','```mermaid\nflowchart LR\n  A[시작] --> B[끝]\n```','pre','→'],
 ['수식','::수식 {x^2 + y^2 = z^2}','p','∑'],
 ['문서 연결','[[{문서 제목}]]','span','↗'],['목차','::목차','p','≡'],
 ['하위 문서','child','action','↳'],['CLI 세션','term','link','⌘'],
 ['프로젝트','projects','link','P'],['작업 결과물','artifacts','link','⇲'],['스킬','vault','link','S'],
 ['위로 이동','up','move','↑'],['아래로 이동','down','move','↓'],['복제','copy','move','⧉']
];
export function template([label,source,tag],html){
  const value=source.replace(/\{(.*)\}/,'$1');
  const selected=source.match(/\{(.*)\}/)?.[1];
  if(!html)return [value,selected];
  if(tag==='table')return ['<table><tbody><tr><th>항목</th><th>내용</th></tr><tr><td>A</td><td>B</td></tr></tbody></table>'];
  if(tag==='hr')return ['<hr>'];
  const v=tag==='p'||tag==='span'?value:tag==='pre'?value.replace(/^```\w*\n|\n```$/g,''):selected;
  if(tag==='pre'&&source.startsWith('```mermaid'))return ['<pre title="mermaid">'+v+'</pre>'];
  const content=tag==='ul'||tag==='ol'?'<li>'+v+'</li>':v;
  return ['<'+tag+'>'+content+'</'+tag+'>',selected];
}
