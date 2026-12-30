use sha2::{Digest,Sha256};

// Match the submitted text, including an optional SMART tag, without retaining the original.
pub fn proof(text:&str,suffix:&str)->String{
    let normalized=text.replace("\r\n","\n").replace('\r',"\n");
    let mut h=Sha256::new();
    if suffix.is_empty(){
        h.update(normalized.trim().as_bytes());
    }else{
        h.update(normalized.trim_start().as_bytes());
        h.update(suffix.trim_end().as_bytes());
    }
    h.finalize().iter().map(|b|format!("{b:02x}")).collect()
}
