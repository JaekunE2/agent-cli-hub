// Keep one static frame. Browser encoders add ICC profiles; remove those and EXIF/XMP.
pub(super) fn clean(bytes:&[u8])->Option<Vec<u8>>{
    let word=|offset|Some(u32::from_le_bytes(bytes.get(offset..offset+4)?.try_into().ok()?));
    if bytes.get(..4)?!=b"RIFF"||bytes.get(8..12)?!=b"WEBP"||word(4)? as usize!=bytes.len()-8{return None}
    let mut out=bytes[..12].to_vec();
    let mut i=12;
    let (mut canvas,mut image,mut alpha)=(None,None,false);
    while i<bytes.len(){
        let begin=i;
        let n=word(i+4)? as usize;
        let chunk=bytes.get(i+8..(i+8).checked_add(n)?)?;
        let kind=bytes.get(i..i+4)?;
        i+=8+n+(n&1);
        if i>bytes.len(){return None}
        match kind{
            b"VP8X" if begin==12&&n==10&&chunk[0]&!0x3c==0&&chunk[1..4]==[0;3]=>{
                let len=|k:usize|u32::from_le_bytes([chunk[k],chunk[k+1],chunk[k+2],0])+1;
                canvas=Some((len(4),len(7)));
                out.extend_from_slice(&bytes[begin..i]);
                out[20]&=0x10;
                continue
            }
            b"ICCP"|b"EXIF"|b"XMP " if canvas.is_some()=>continue,
            b"ALPH" if canvas.is_some()&&!alpha&&image.is_none()&&n>1=>alpha=true,
            b"VP8L" if image.is_none()&&!alpha&&n>5&&chunk[0]==0x2f&&chunk[4]&0xe0==0=>{
                let bits=u32::from_le_bytes(chunk[1..5].try_into().ok()?);
                image=Some((1+(bits&0x3fff),1+((bits>>14)&0x3fff)))
            }
            b"VP8 " if image.is_none()&&n>10&&chunk[0]&1==0&&chunk[3..6]==[0x9d,1,0x2a]=>{
                let len=|k:usize|u16::from_le_bytes([chunk[k],chunk[k+1]])as u32&0x3fff;
                image=Some((len(6),len(8)))
            }
            _=>return None,
        }
        out.extend_from_slice(&bytes[begin..i]);
    }
    let (w,h)=image?;
    if w==0||h==0||w>super::MAX_IMAGE_DIM||h>super::MAX_IMAGE_DIM||canvas.is_some_and(|c|c!=(w,h)){return None}
    let len=out.len()as u32-8;
    out[4..8].copy_from_slice(&len.to_le_bytes());
    Some(out)
}
