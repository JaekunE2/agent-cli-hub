'use strict';
async function wikiProof(result,ask,status,confirmCost){
  const {text,citations}=result;
  const answer=text.split('\n').filter(s=>s.trim()&&!/^#/.test(s));
  const claims=answer.map(s=>s.replace(/\[\[[^\]]+\]\]/g,'').trim()).filter(s=>s.length>2);
  if(!claims.length||JSON.stringify(claims).length>2800)throw Error('답변 범위를 좁혀 다시 질문하세요.');
  const batches=wikiChunks(citations,false,5000-JSON.stringify(claims).length);
  if(batches.length>5&&!await confirmCost(batches.length))throw Error('대조를 취소했습니다.');
  const rows=claims.map(claim=>({claim,for:null,against:null}));
  for(const [i,docs] of batches.entries()){
    status('근거 대조 '+(i+1)+' / '+batches.length);
    const data=wikiJSON(await ask('claims 각 문장을 docs와 비교합니다. 근거가 직접 뒷받침하면 for, 반박하면 against, 불확실하면 생략합니다. 문장 번호와 문서 번호는 0부터입니다. quote는 해당 본문의 연속된 글자 8~180자를 그대로 복사합니다. JSON만 반환하세요. {"checks":[{"claim":0,"doc":0,"kind":"for","quote":"원문 그대로"}]}',{claims,docs}));
    if(!Array.isArray(data?.checks))throw Error('근거 대조 응답을 확인하세요.');
    for(const item of data.checks){
      if(!Number.isInteger(item?.claim)||!Number.isInteger(item.doc))continue;
      const row=rows[item.claim],doc=docs[item.doc],quote=item.quote;
      if(!row||!doc||!['for','against'].includes(item.kind)||typeof quote!=='string'||
         quote.trim().length<8||quote.length>180||!doc.본문.includes(quote))continue;
      row[item.kind]??={source:doc.source,quote};
    }
  }
  return rows;
}
function wikiProofView(out,rows){
  const box=document.createElement('div');
  box.textContent='AI 판단입니다. 인용문은 검토 당시 문서와 일치합니다.';
  for(const row of rows){
    const details=document.createElement('details'),label=document.createElement('summary');
    const state=row.against?row.for?'근거 충돌':'반박 근거':row.for?'지지 근거':'근거 부족';
    label.textContent=state+' · '+row.claim;
    details.append(label);
    for(const [kind,ref] of [['지지',row.for],['반박',row.against]])if(ref){
      const p=document.createElement('blockquote');
      p.textContent=kind+' '+ref.source+' · '+ref.quote;
      details.append(p);
    }
    box.append(details);
  }
  out.append(box);
}
