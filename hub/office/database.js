import init from 'sql.js/dist/sql-wasm-browser.js';
import wasmBinary from 'sql.js/dist/sql-wasm-browser.wasm';
import './tools.css';

export async function open(host,data){
  const SQL=await init({wasmBinary});
  const db=new SQL.Database(data);
  db.run('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
  const tables=db.exec("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 500")[0];
  host.className='work';
  host.innerHTML='<nav><select aria-label="테이블"></select><button>이전</button><button>다음</button><span role="status"></span></nav><div class="surface"><table></table></div>';
  const select=host.querySelector('select'),table=host.querySelector('table');
  const [prev,next]=host.querySelectorAll('button');
  const note=host.querySelector('span');
  document.querySelector('#bar button').remove();
  document.querySelector('#bar output').textContent='읽기 전용 · 50행씩 표시';
  for(const [name] of tables?.values||[])select.add(new Option(name,name));
  let page=0;
  function draw(){
    table.replaceChildren();
    prev.disabled=!page;
    next.disabled=true;
    if(!select.length){note.textContent='테이블 없음';return}
    try{
      const name=select.value.replaceAll('"','""');
      const stmt=db.prepare('SELECT * FROM "'+name+'" LIMIT 51 OFFSET '+page*50);
      try{
        function line(row,tag){
          const tr=table.insertRow();
          for(const value of row.slice(0,100)){
            const cell=document.createElement(tag);
            cell.textContent=value instanceof Uint8Array?'바이너리 '+value.length+'B':String(value??'NULL').slice(0,500);
            tr.append(cell);
          }
        }
        line(stmt.getColumnNames(),'th');
        let n=0;
        while(n<50&&stmt.step()){line(stmt.get(),'td');n++}
        next.disabled=n<50||!stmt.step();
        note.textContent=n?(page*50+1)+'–'+(page*50+n)+'행':'빈 테이블';
      }finally{stmt.free()}
    }catch{note.textContent='이 테이블을 읽을 수 없습니다.'}
  }
  select.onchange=()=>{page=0;draw()};
  prev.onclick=()=>{page--;draw()};
  next.onclick=()=>{page++;draw()};
  draw();
}
