use super::*;

impl Identity{
    pub(in super::super) fn fresh()->Option<Self>{
        let name=wide(&format!("AgentCliHub.Task.{}",uuid().ok()?));
        let mut sid=null_mut();
        // Derive a unique identity without creating a persistent user profile.
        if unsafe{DeriveAppContainerSidFromAppContainerName(name.as_ptr(),&mut sid)}!=0||sid.is_null(){return None}
        Some(Self(sid))
    }
}

// Read back the actual Windows descriptor even when profileless process startup is unavailable.
fn descriptor(path:&Path)->String{
    let info=DACL_SECURITY_INFORMATION|LABEL_SECURITY_INFORMATION;
    let (mut raw,mut dacl,mut label)=(null_mut(),null_mut(),null_mut());
    let code=unsafe{GetNamedSecurityInfoW(wide(path.to_str().unwrap()).as_ptr(),SE_FILE_OBJECT,info,
        null_mut(),null_mut(),&mut dacl,&mut label,&mut raw)};
    assert_eq!(code,0);
    let _data=Local(raw);
    let (mut ptr,mut n)=(null_mut(),0);
    assert_ne!(unsafe{ConvertSecurityDescriptorToStringSecurityDescriptorW(raw,1,info,&mut ptr,&mut n)},0);
    let _text=Local(ptr.cast());
    String::from_utf16(unsafe{std::slice::from_raw_parts(ptr,n as usize)}).unwrap()
}

#[test]
fn new_staging_acl_is_private_and_inherited_by_named_files(){
    let tmp=tempfile::tempdir().unwrap();
    let identity=Identity::fresh().unwrap();
    let sid=identity.sid().unwrap();
    let parent=descriptor(tmp.path());
    let work=tmp.path().join("work");
    let inputs=inputs::Inputs::from([("src/test.txt".into(),b"sample".to_vec())]);
    identity.workspace(&work,&inputs).unwrap();
    let stage=descriptor(&work);
    assert!(stage.starts_with("D:P"));
    assert!(stage.contains(&sid)&&stage.contains(";;;LW)"));
    assert!(descriptor(&work.join("src/test.txt")).contains(&sid));
    assert!(!stage.contains(";;;WD)")&&!stage.contains(";;;AU)"));
    assert!(parent==descriptor(tmp.path())&&!parent.contains(&sid));
}
