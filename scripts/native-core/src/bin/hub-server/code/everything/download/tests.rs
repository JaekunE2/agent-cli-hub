use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
#[test]
fn only_exact_cli_member(){
    let bytes=STANDARD.decode("UEsDBBQAAAAIAFGWnV1Cbl8tDAAAAAcAAAAGAAAAZXMuZXhlAQcA+P9NWiB0ZXN0UEsBAhQAFAAAAAgAUZadXUJuXy0MAAAABwAAAAYAAAAAAAAAAAAAAAAAAAAAAGVzLmV4ZVBLBQYAAAAAAQABADQAAAAwAAAAAAA=").unwrap();
    assert_eq!(contents(bytes.clone()).ok().unwrap(),b"MZ test");
    let mut moved=bytes.clone();
    for index in 0..moved.len()-6{
        if moved[index..index+6]==*b"es.exe"{moved[index..index+6].copy_from_slice(b"../exe")}
    }
    assert!(contents(moved).is_err());
    let mut corrupt=bytes;
    corrupt[36]=0;
    assert!(contents(corrupt).is_err());
    assert!(contents(vec![]).is_err());
}
