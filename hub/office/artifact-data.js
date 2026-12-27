const csv=require('papaparse');
function json(s){
  return JSON.parse(s,(_,v)=>{
    if(Number.isInteger(v)&&!Number.isSafeInteger(v))throw Error('큰 정수는 문자열로 저장하세요.');
    return v;
  });
}
function table(s){
  const {data,errors}=csv.parse(s,{delimiter:',',skipEmptyLines:true});
  if(errors.length||!data.length||data.some(r=>r.length!==data[0].length))throw Error('CSV 열 개수를 확인하세요.');
  return data;
}
const encode=rows=>'\ufeff'+csv.unparse(rows,{escapeFormulae:true});
module.exports=async function data(id,files){
  const texts=[];
  for(const file of files)texts.push(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
  const [s]=texts;
  if(id==='join')return texts.join('\n\n');
  if(id==='unique')return [...new Set(s.split(/\r?\n/))].join('\n');
  if(id==='json-format'||id==='json-min')return JSON.stringify(json(s),null,id==='json-min'?0:2);
  if(id==='json-csv'){
    const rows=json(s);
    if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r||Array.isArray(r)||typeof r!=='object'))throw Error('객체 배열을 입력하세요.');
    const keys=[...new Set(rows.flatMap(Object.keys))];
    if(!keys.length||rows.length*keys.length>1000000)throw Error('표 크기를 확인하세요.');
    return encode([keys,...rows.map(r=>keys.map(k=>{
      if(!Object.hasOwn(r,k))return '';
      return typeof r[k]==='object'?JSON.stringify(r[k]):r[k];
    }))]);
  }
  const [head,...rows]=table(s);
  if(id==='csv-merge'){
    const result=[head,...rows];
    for(const text of texts.slice(1)){
      const [h,...lines]=table(text);
      if(JSON.stringify(h)!==JSON.stringify(head))throw Error('CSV 헤더가 다릅니다.');
      for(const row of lines)result.push(row);
    }
    return encode(result);
  }
  if(id==='csv-md'){
    const line=r=>'| '+r.map(v=>v.replaceAll('|','\\|').replace(/\r?\n/g,'<br>')).join(' | ')+' |';
    return [head,head.map(()=>'---'),...rows].map(line).join('\n');
  }
  if(new Set(head).size!==head.length||head.some(k=>!k.trim()))throw Error('열 이름이 중복되거나 비었습니다.');
  if(JSON.stringify(head).length*rows.length>16000000)throw Error('JSON 출력이 너무 큽니다.');
  return JSON.stringify(rows.map(r=>Object.fromEntries(head.map((k,i)=>[k,r[i]]))),null,2);
};
