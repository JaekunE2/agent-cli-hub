// Refuse large Office archives before asking the workbook parser to inflate them.
export function checkArchive(buffer){
  const data=new DataView(buffer);
  const uint=i=>data.getUint32(i,true),short=i=>data.getUint16(i,true);
  let end=buffer.byteLength-22;
  const min=Math.max(0,end-65535);
  while(end>=min && uint(end)!==0x06054b50)end--;
  if(end<min)throw Error();
  const count=short(end+10);
  let pos=uint(end+16), size=0;
  if(count>2000)throw Error();
  let complex=false;
  const decoder=new TextDecoder();
  for(let n=0;n<count;n++){
    if(pos>=end || uint(pos)!==0x02014b50)throw Error();
    const name=decoder.decode(new Uint8Array(buffer,pos+46,short(pos+28)));
    if(/^xl\/(?:charts|pivotTables|pivotCache|externalLinks|slicers|drawings)\//i.test(name))complex=true;
    size+=uint(pos+24);
    if(size>32*1024*1024)throw {userMessage:'압축을 풀면 32 MB를 넘는 파일은 열 수 없습니다.'};
    pos+=46+short(pos+28)+short(pos+30)+short(pos+32);
  }
  if(pos!==end)throw Error();
  return complex;
}
