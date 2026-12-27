const categories={
  image:['이미지','크기 · 자르기 · 압축'],pdf:['PDF','합치기 · 분할 · 변환'],
  media:['영상·음성','구간 편집 · 인코딩'],files:['파일','ZIP · 이름 변경'],
  data:['데이터','CSV · 표 · 통계'],text:['텍스트','글자 수 · 비교 · 정리'],
  code:['개발','JSON · 코드 · 인코딩'],design:['디자인','색상 · 글꼴 · 레이아웃'],
  calc:['계산','단위 · 날짜 · 수식'],business:['업무','견적 · 비용 · 일정'],
  social:['소셜','QR · 게시물 · 웹'],security:['보안','비밀번호 · 해시']
};
const labels={
  'image-resizer':'이미지 크기 조절','image-compressor':'이미지 압축','image-cropper':'이미지 자르기',
  'merge-pdf':'PDF 합치기','split-pdf':'PDF 분할','compress-pdf':'PDF 압축','pdf-to-jpg':'PDF → JPG',
  'trim-video':'영상 자르기','resize-video':'영상 해상도 변경','audio-trimmer':'음성 자르기',
  'word-counter':'글자 수와 단어 수','csv-json-converter':'CSV ↔ JSON','json-formatter':'JSON 정리',
  'qr-code-generator':'QR 코드 만들기','json-diff':'JSON 비교','pdf-editor':'PDF 편집'
};
const synonyms={
  '합치기':'merge join combine','병합':'merge join combine','분할':'split','나누기':'split',
  '변환':'convert converter to','압축':'compress zip minif','자르기':'trim crop cut',
  '크기':'resize size','축소':'resize compress','사진':'image photo','동영상':'video',
  '영상':'video','오디오':'audio','음성':'audio','소리':'audio','비교':'compare diff',
  '색상':'color palette','글자':'text character','추출':'extract','회전':'rotate',
  '배경':'background','제거':'remove delete','날짜':'date day','엑셀':'excel xlsx',
  '문서':'document pdf','편집':'editor edit','비밀번호':'password','서명':'sign'
};
function supports(t,inputs,limits){
  const a=t.accepts;
  // Jellykit file-index v1: min/max files and per-file byte limit.
  if(!a?.kinds||inputs.length<(limits?.[6]||a.minFiles||1)||
    inputs.length>(limits?.[7]||a.maxFiles||40)||
    limits?.[14]&&inputs.some(f=>f.size>limits[14]))return false;
  const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',
    pdf:'application/pdf',csv:'text/csv',tsv:'text/tab-separated-values',json:'application/json',
    txt:'text/plain',md:'text/markdown',mp4:'video/mp4',mp3:'audio/mpeg',wav:'audio/wav',zip:'application/zip'};
  return inputs.every(({type,ext})=>{
    const mime=types[ext]||type||'';
    return a.kinds.some(k=>k==='*'||k===mime||
      k==='image:raster'&&mime.startsWith('image/')&&mime!=='image/svg+xml'||
      k==='textual'&&(mime.startsWith('text/')||mime==='application/json')||
      k.endsWith('/*')&&mime.startsWith(k.slice(0,-1)));
  });
}
function matches(t,query){
  const haystack=[categories[t.category][0],labels[t.slug],t.title,t.id,...(t.keywords||[])].join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(w=>haystack.includes(w)||
    (Object.hasOwn(synonyms,w)&&synonyms[w].split(' ').some(a=>haystack.includes(a))));
}
