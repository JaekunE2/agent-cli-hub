use super::*;
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD as B64};
use p256::{SecretKey,PublicKey,ecdsa::{SigningKey,Signature,signature::Signer},elliptic_curve::{sec1::ToEncodedPoint,rand_core::OsRng}};
mod message;
pub(super) use message::encrypt;
pub(super) fn key<const N:usize>(s:&V)->Option<[u8;N]>{
    let raw=s.as_str()?;
    if raw.len()!=(N*8).div_ceil(6){return None}
    B64.decode(raw).ok()?.try_into().ok()
}
pub(super) fn peer(sub:&V)->Option<PublicKey>{
    let bytes=key::<65>(&sub["keys"]["p256dh"])?;
    if bytes[0]!=4{return None}
    PublicKey::from_sec1_bytes(&bytes).ok()
}
pub(super) struct Identity{
    signer:SigningKey,
    pub(super) public:String
}
impl Identity{
    pub(super) fn open(jwk:Option<&V>)->Option<Self>{
        let secret=match jwk{
            None=>SecretKey::random(&mut OsRng),
            Some(v) if v["kty"]=="EC"&&v["crv"]=="P-256"=>SecretKey::from_slice(&key::<32>(&v["d"])?).ok()?,
            _=>return None
        };
        let point=secret.public_key().to_encoded_point(false);
        let out=Self{signer:secret.into(),public:B64.encode(point.as_bytes())};
        if let Some(v)=jwk{
            let saved=out.jwk();
            if v["x"]!=saved["x"]||v["y"]!=saved["y"]{return None}
        }
        Some(out)
    }
    pub(super) fn jwk(&self)->V{
        let p=self.signer.verifying_key().to_encoded_point(false);
        let xy=p.as_bytes();
        json!({"kty":"EC","crv":"P-256","d":B64.encode(self.signer.to_bytes()),
            "x":B64.encode(&xy[1..33]),"y":B64.encode(&xy[33..65])})
    }
    pub(super) fn authorization(&self,aud:&str)->String{
        let header=B64.encode(br#"{"typ":"JWT","alg":"ES256"}"#);
        let claims=json!({"aud":aud,"exp":chrono::Utc::now().timestamp()+3600,
            "sub":"https://github.com/JaekunE2/agent-cli-hub"});
        let data=format!("{header}.{}",B64.encode(claims.to_string()));
        let sig:Signature=self.signer.sign(data.as_bytes());
        format!("vapid t={data}.{}, k={}",B64.encode(sig.to_bytes()),self.public)
    }
}
