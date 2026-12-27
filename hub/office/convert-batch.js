import {zipSync} from 'fflate';
export async function bundle(files,port){
  try{
    const entries=Object.create(null);
    for(const [i,f] of files.entries()){
      const name=f.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');
      entries[(i+1)+'-'+name]=new Uint8Array(await f.arrayBuffer());
    }
    port.postMessage(new Blob([zipSync(entries,{level:0})],{type:'application/zip'}));
  }catch{port.postMessage(null)}
}
