use super::*;
use image::{ImageFormat,ImageReader,Limits};
fn load(bytes:&[u8])->Result<ImageReader<std::io::Cursor<&[u8]>>>{
    let mut r=ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format().map_err(|_|BAD)?;
    if !matches!(r.format(),Some(ImageFormat::Jpeg|ImageFormat::Png)){return Err(BAD)}
    let mut limits=Limits::default();
    limits.max_image_width=Some(24000);
    limits.max_image_height=Some(24000);
    limits.max_alloc=Some(128<<20);
    r.limits(limits);
    Ok(r)
}
pub(super) fn add(pdf:&mut Document,parent:ObjectId,bytes:Vec<u8>,left:&mut u64)->Result<ObjectId>{
    let (w,h)=load(&bytes)?.into_dimensions().map_err(|_|BAD)?;
    let n=w as u64*h as u64;
    if n==0||n>*left||n>20_000_000{return Err(BAD)}
    *left-=n;
    let img=load(&bytes)?.decode().map_err(|_|BAD)?;
    let mut dict=dictionary!{"Type"=>"XObject","Subtype"=>"Image","Width"=>w,"Height"=>h,
        "BitsPerComponent"=>8,"ColorSpace"=>"DeviceRGB"};
    if img.color().has_alpha(){
        let alpha:Vec<u8>=img.to_rgba8().pixels().map(|p|p.0[3]).collect();
        if alpha.iter().any(|&v|v!=255){
            let mut gray=dict.clone();
            gray.set("ColorSpace","DeviceGray");
            let mut mask=Stream::new(gray,alpha);
            mask.compress().map_err(|_|FAIL)?;
            dict.set("SMask",pdf.add_object(mask));
        }
    }
    let mut data=Stream::new(dict,img.into_rgb8().into_raw());
    data.compress().map_err(|_|FAIL)?;
    let image=pdf.add_object(data);
    let (x,y)=(w as f32*0.75,h as f32*0.75);
    let draw=pdf.add_object(Stream::new(Dictionary::new(),format!("q {x} 0 0 {y} 0 0 cm /Im0 Do Q").into_bytes()));
    Ok(pdf.add_object(dictionary!{"Type"=>"Page","Parent"=>parent,
        "MediaBox"=>vec![0.into(),0.into(),x.into(),y.into()],
        "Resources"=>dictionary!{"XObject"=>dictionary!{"Im0"=>image}},"Contents"=>draw}))
}
