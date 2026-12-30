use super::*;
impl Scan{
    pub(super) fn walk(&mut self,root:&Path,dir:&Path,depth:usize,token:&str)->Result<(),String>{
        let (entries,pages,bytes,index)=if self.project{(4000,500,4<<20,1<<18)}else{(10000,2000,LIMIT,2<<20)};
        for item in fs::read_dir(dir).map_err(|_|BAD)?{
            self.entries+=1;
            if self.entries>entries{self.skipped+=1;break}
            let file=item.map_err(|_|BAD)?.path();
            let Some(name)=file.file_name().and_then(|n|n.to_str()) else{self.skipped+=1;continue};
            if name.starts_with('.') {continue}
            let Ok(meta)=file.symlink_metadata()else{self.skipped+=1;continue};
            if !crate::archive::file::plain(&meta){self.skipped+=1;continue}
            if name.contains('\\'){self.skipped+=1;continue}
            let id=file.strip_prefix(root).map_err(|_|BAD)?.to_str().ok_or(BAD)?.replace('\\',"/");
            if meta.is_dir(){
                if !self.project&&id.eq_ignore_ascii_case("raw/files"){continue}
                if depth<4{self.walk(root,&file,depth+1,token)?}else{self.skipped+=1}
                continue
            }
            let lower=name.to_ascii_lowercase();
            if !lower.ends_with(".md")||depth==0&&(lower=="schema.md"||!self.project&&lower=="log.md"){continue}
            let idx=depth==0&&lower=="index.md";
            if idx&&self.recall{continue}
            let max=if idx{index}else{65536.min(bytes-self.bytes)};
            if !idx&&self.pages.len()>=pages||clean(&id,token)!=id{self.skipped+=1;continue}
            let Ok(Some(bytes))=files::read(&file,max) else{self.skipped+=1;continue};
            let Ok(raw)=std::str::from_utf8(&bytes)else{self.skipped+=1;continue};
            let masked=clean(raw,token);
            let body=masked.trim_start_matches('\u{feff}').replace("\r\n","\n");
            if idx{self.index=Some(body);continue}
            self.bytes+=bytes.len();
            let mut row=json!({"id":id,"text":body,"bytes":bytes.len(),"hub":false,"mtime":mtime(&meta)});
            if !self.recall&&!self.project&&!id.to_ascii_lowercase().starts_with("raw/")&&raw==masked{row["revision"]=json!(digest(&bytes))}
            if !self.project{original::split(&mut row)}
            self.pages.push(row)
        }
        Ok(())
    }
}
