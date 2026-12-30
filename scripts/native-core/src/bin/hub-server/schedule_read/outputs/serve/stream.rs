use axum::body::{Body,Bytes};
use std::io::{self,Read,Seek,SeekFrom};
use crate::archive::Output;
pub fn len(out:&Output)->usize{
    match out{Output::Archive(v)=>v.len(),Output::Live(_,n)=>*n}
}
pub fn body(out:Output,start:usize,size:usize)->Body{
    let file=match out{
        Output::Archive(v)=>return Body::from(Bytes::from(v).slice(start..start+size)),
        Output::Live(f,_)=>f
    };
    let state=Some((file,start,size));
    Body::from_stream(futures_util::stream::unfold(state,|state|async move{
        let (mut file,offset,left)=state?;
        if left==0{return None}
        let read=tokio::task::spawn_blocking(move||->io::Result<_>{
            if offset!=0{file.seek(SeekFrom::Start(offset as u64))?;}
            let length=left.min(65536);
            let mut chunk=vec![0;length];
            file.read_exact(&mut chunk)?;
            Ok((Bytes::from(chunk),(file,0,left-length)))
        }).await;
        Some(match read{
            Ok(Ok((chunk,next)))=>(Ok(chunk),Some(next)),
            Ok(Err(e))=>(Err(e),None),
            Err(_)=>(Err(io::Error::other("Output read failed")),None)
        })
    }))
}
