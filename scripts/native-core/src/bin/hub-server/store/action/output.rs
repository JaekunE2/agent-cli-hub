use super::*;
use std::collections::VecDeque;

#[derive(Default)]
pub(super) struct Tail(VecDeque<u8>);
impl Tail{
    fn push(&mut self,bytes:&[u8]){
        self.0.extend(bytes);
        self.0.drain(..self.0.len().saturating_sub(32000));
    }
    pub fn value(&mut self)->V{json!(String::from_utf8_lossy(self.0.make_contiguous()))}
}

#[cfg(windows)]
pub(super) struct Pipe<T>(T);
#[cfg(windows)]
impl<T:std::io::Read+std::os::windows::io::AsRawHandle> Pipe<T>{
    pub fn new(stream:T)->Self{Self(stream)}
    pub fn pump(&mut self,tail:&mut Tail)->bool{
        use windows_sys::Win32::System::Pipes::PeekNamedPipe;
        use std::ptr::null_mut;
        let mut block=[0;8192];
        let mut dirty=false;
        for _ in 0..16{
            let mut available=0;
            // Borrow the child pipe for this call only. No data buffer is supplied.
            let ok=unsafe{PeekNamedPipe(self.0.as_raw_handle(),null_mut(),0,null_mut(),&mut available,null_mut())};
            if ok==0||available==0{break}
            let count=block.len().min(available as usize);
            let Ok(n)=self.0.read(&mut block[..count])else{break};
            if n==0{break}
            tail.push(&block[..n]);dirty=true;
        }
        dirty
    }
}

#[cfg(not(windows))]
pub(super) struct Pipe(std::sync::mpsc::Receiver<Vec<u8>>);
#[cfg(not(windows))]
impl Pipe{
    pub fn new(mut stream:impl std::io::Read+Send+'static)->Self{
        let (tx,rx)=std::sync::mpsc::sync_channel(8);
        std::thread::spawn(move||{
            let mut block=[0;8192];
            while let Ok(n)=stream.read(&mut block){
                if n==0||tx.send(block[..n].to_vec()).is_err(){break}
            }
        });
        Self(rx)
    }
    pub fn pump(&mut self,tail:&mut Tail)->bool{
        let mut dirty=false;
        for bytes in self.0.try_iter().take(16){tail.push(&bytes);dirty=true}
        dirty
    }
}
