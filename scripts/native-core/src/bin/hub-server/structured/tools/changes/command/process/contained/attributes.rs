use super::*;
use windows_sys::Win32::Foundation::{DuplicateHandle,DUPLICATE_SAME_ACCESS};

// WinBase.h PROCESS_CREATION_CHILD_PROCESS_RESTRICTED
const NO_CHILDREN:u32=1;

pub(super) fn inherit(file:&File)->Option<OwnedHandle>{
    let mut dst=null_mut();
    unsafe{
        let current=GetCurrentProcess();
        if DuplicateHandle(current,file.as_raw_handle(),current,&mut dst,0,1,DUPLICATE_SAME_ACCESS)==0{return None}
        Some(OwnedHandle::from_raw_handle(dst))
    }
}

pub(super) struct Attributes(Vec<usize>);
impl Drop for Attributes{
    fn drop(&mut self){unsafe{DeleteProcThreadAttributeList(self.ptr())}}
}

impl Attributes{
    pub fn new(caps:&SECURITY_CAPABILITIES,handles:&[HANDLE;3])->Option<Self>{
        let mut bytes=0;
        unsafe{
            InitializeProcThreadAttributeList(null_mut(),3,0,&mut bytes);
            if bytes==0{return None}
            let mut buf=vec![0usize;bytes.div_ceil(size_of::<usize>())];
            if InitializeProcThreadAttributeList(buf.as_mut_ptr().cast(),3,0,&mut bytes)==0{return None}
            let mut attrs=Self(buf);
            attrs.set(PROC_THREAD_ATTRIBUTE_HANDLE_LIST,handles)?;
            attrs.set(PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES,caps)?;
            attrs.set(PROC_THREAD_ATTRIBUTE_CHILD_PROCESS_POLICY,&NO_CHILDREN)?;
            Some(attrs)
        }
    }
    pub fn ptr(&mut self)->LPPROC_THREAD_ATTRIBUTE_LIST{self.0.as_mut_ptr().cast()}
    fn set<T>(&mut self,key:u32,value:&T)->Option<()>{
        let ok=unsafe{UpdateProcThreadAttribute(self.ptr(),0,key as usize,
            (value as *const T).cast(),size_of::<T>(),null_mut(),null())};
        (ok!=0).then_some(())
    }
}
