use std::{fs,io,path::Path};
pub fn hash(file:&Path)->io::Result<String>{
    use sha2::{Digest,Sha256};
    fs::File::open(file).and_then(|mut f|{
        let mut h=Sha256::new();
        let mut bytes=[0;32768];
        loop {
            let n=io::Read::read(&mut f,&mut bytes)?;
            if n==0{break}
            h.update(&bytes[..n]);
        }
        Ok(h.finalize()[..6].iter().map(|b|format!("{b:02x}")).collect::<String>())
    })
}
