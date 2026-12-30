use super::*;
use windows_sys::Win32::{Foundation::RECT,Graphics::Gdi::*,Storage::Xps::PrintWindow};
use std::ptr::null_mut;
struct Canvas{dc:HDC,pixels:HBITMAP,prior:HGDIOBJ}
impl Drop for Canvas{
    fn drop(&mut self){
        // SAFETY: each GDI object is owned once and detached before destruction.
        unsafe{
            if !self.prior.is_null(){SelectObject(self.dc,self.prior);}
            DeleteDC(self.dc);
            if !self.pixels.is_null(){DeleteObject(self.pixels);}
        }
    }
}
pub fn shot(raw:usize,pid:u32,width:usize,old:&str)->Option<axum::response::Response>{
    let hwnd=raw as HWND;
    let mut rect=RECT::default();
    let mut affinity=0;
    if !matches(hwnd,pid){return None}
    // SAFETY: preview only the selected window, with checked 32-bit, top-down pixel dimensions.
    unsafe{
        if IsIconic(hwnd)!=0||IsHungAppWindow(hwnd)!=0||GetWindowRect(hwnd,&mut rect)==0||
            GetWindowDisplayAffinity(hwnd,&mut affinity)==0||affinity!=0{return None}
        let w=rect.right.checked_sub(rect.left)?;
        let h=rect.bottom.checked_sub(rect.top)?;
        if !(1..=8192).contains(&w)||!(1..=8192).contains(&h)||w*h>12_000_000{return None}
        let dc=CreateCompatibleDC(null_mut());
        if dc.is_null(){return None}
        let mut c=Canvas{dc,pixels:null_mut(),prior:null_mut()};
        let mut info=BITMAPINFO::default();
        info.bmiHeader=BITMAPINFOHEADER{biSize:std::mem::size_of::<BITMAPINFOHEADER>()as u32,biWidth:w,biHeight:-h,
            biPlanes:1,biBitCount:32,biCompression:BI_RGB,..Default::default()};
        let mut data=null_mut();
        c.pixels=CreateDIBSection(dc,&info,DIB_RGB_COLORS,&mut data,null_mut(),0);
        if c.pixels.is_null()||data.is_null(){return None}
        c.prior=SelectObject(dc,c.pixels);
        if c.prior.is_null()||!matches(hwnd,pid)||PrintWindow(hwnd,dc,PW_RENDERFULLCONTENT)==0||
            GdiFlush()==0||!matches(hwnd,pid){return None}
        let bytes=std::slice::from_raw_parts(data as *const u8,(w*h*4)as usize);
        image::encode(bytes,w as usize,h as usize,width,old)
    }
}
