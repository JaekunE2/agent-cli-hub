#[cfg(not(windows))]
pub(crate) fn protect(_:&[u8],_:&str,_:bool)->Option<Vec<u8>>{None}

#[cfg(windows)]
pub(crate) fn protect(bytes:&[u8],bind:&str,encrypt:bool)->Option<Vec<u8>>{
    use std::ptr::{null,null_mut};
    use windows_sys::Win32::{Foundation::LocalFree,Security::Cryptography::*};
    if bytes.is_empty()||bytes.len()>1024*1024||bind.is_empty()||bind.len()>4096{return None}
    let blob=|x:&[u8]|CRYPT_INTEGER_BLOB{cbData:x.len() as u32,pbData:x.as_ptr().cast_mut()};
    let (input,context)=(blob(bytes),blob(bind.as_bytes()));
    let mut out=CRYPT_INTEGER_BLOB{cbData:0,pbData:null_mut()};
    unsafe{
        let ok=if encrypt{
            CryptProtectData(&input,null(),&context,null(),null(),CRYPTPROTECT_UI_FORBIDDEN,&mut out)
        }else{
            CryptUnprotectData(&input,null_mut(),&context,null(),null(),CRYPTPROTECT_UI_FORBIDDEN,&mut out)
        };
        if ok==0||out.pbData.is_null(){return None}
        let buf=std::slice::from_raw_parts_mut(out.pbData,out.cbData as usize);
        let result=buf.to_vec();
        buf.fill(0);
        LocalFree(out.pbData.cast());
        Some(result)
    }
}
