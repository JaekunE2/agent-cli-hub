use super::*;
use p256::ecdh::EphemeralSecret;
use aes_gcm::{Aes128Gcm,KeyInit,aead::Aead};
use sha2::Sha256;
use hkdf::Hkdf;

// RFC 8291, a single final record. The installation key is only used for VAPID.
pub(crate) fn encrypt(device:&V,event:&V)->Option<Vec<u8>>{
    let mut payload=serde_json::to_vec(event).ok()?;
    if payload.len()>3993{return None}
    payload.push(2);
    let recipient=peer(device)?;
    let ephemeral=EphemeralSecret::random(&mut OsRng);
    let public=ephemeral.public_key().to_encoded_point(false);
    let shared=ephemeral.diffie_hellman(&recipient);
    let auth=key::<16>(&device["keys"]["auth"])?;
    let mut info=b"WebPush: info\0".to_vec();
    info.extend_from_slice(recipient.to_encoded_point(false).as_bytes());
    info.extend_from_slice(public.as_bytes());
    let mut ikm=[0u8;32];
    Hkdf::<Sha256>::new(Some(&auth),shared.raw_secret_bytes()).expand(&info,&mut ikm).ok()?;
    let mut salt=[0u8;16];
    getrandom::fill(&mut salt).ok()?;
    let kdf=Hkdf::<Sha256>::new(Some(&salt),&ikm);
    let mut key=[0u8;16];
    let mut nonce=[0u8;12];
    kdf.expand(b"Content-Encoding: aes128gcm\0",&mut key).ok()?;
    kdf.expand(b"Content-Encoding: nonce\0",&mut nonce).ok()?;
    let cipher=Aes128Gcm::new_from_slice(&key).ok()?;
    let encrypted=cipher.encrypt(&nonce.into(),payload.as_slice()).ok()?;
    let mut body=salt.to_vec();
    body.extend_from_slice(&[0,0,16,0,65]);
    body.extend_from_slice(public.as_bytes());
    body.extend_from_slice(&encrypted);
    Some(body)
}
