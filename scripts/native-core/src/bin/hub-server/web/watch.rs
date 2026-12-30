use super::*;
use windows_sys::Win32::{Foundation::{INVALID_HANDLE_VALUE,WAIT_OBJECT_0},
    Storage::FileSystem::*,System::Threading::WaitForSingleObject};

// One signal per watched directory, checked only while a dashboard is listening.
#[derive(Default)]
pub(crate) struct Watch(Vec<isize>);
impl Watch{
    fn open(&mut self){
        let mut paths=std::collections::BTreeSet::from(["public"]);
        let tags=mobile::tags()+&crate::plugins::tags();
        for part in tags.split("src=\"/plugins/").skip(1){
            if let Some((folder,_))=part.split_once('/') {paths.insert(folder);}
        }
        let Ok(cwd)=std::env::current_dir()else{return};
        for name in paths{
            let root=if name=="public"{"public".to_owned()}else{format!("plugins/{name}")};
            if !crate::library::files::directory(&cwd.join(&root)).unwrap_or(false){continue}
            let wide:Vec<u16>=root.encode_utf16().chain([0]).collect();
            let mask=FILE_NOTIFY_CHANGE_LAST_WRITE|FILE_NOTIFY_CHANGE_SIZE|FILE_NOTIFY_CHANGE_FILE_NAME;
            // NUL-terminated path stays alive during the call. Drop owns each successful handle.
            let handle=unsafe{FindFirstChangeNotificationW(wide.as_ptr(),0,mask)};
            if handle!=INVALID_HANDLE_VALUE{self.0.push(handle as isize)}
        }
    }
    pub(crate) async fn tick(&mut self,h:&Hub){
        let Some(old)=revision()else{return};
        let mut dirty=self.0.is_empty();
        if dirty{self.open()}
        self.0.retain(|&id|unsafe{
            let handle=id as _;
            if WaitForSingleObject(handle,0)!=WAIT_OBJECT_0{return true}
            dirty=true;
            if FindNextChangeNotification(handle)!=0{return true}
            FindCloseChangeNotification(handle);
            false
        });
        if dirty&&release::loaded().await.is_some_and(|p|p.revision!=old){
            crate::events::publish(&h.bus,"overview",&serde_json::json!({}));
        }
    }
}
impl Drop for Watch{
    fn drop(&mut self){
        for id in self.0.drain(..){unsafe{FindCloseChangeNotification(id as _);}}
    }
}
