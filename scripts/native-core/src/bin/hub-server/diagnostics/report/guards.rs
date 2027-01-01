use super::*;

#[test]
fn private_values_and_paths_are_not_exported(){
    let raw=r#"문제 보고
.token = SAMPLE_SECRET
Bearer short
password="hidden phrase"
Cookie: sid=sample-cookie
D:\private folder\sample.log
/opt/project/folder
C:\Users\Example Name\private-branch\report.log
/home/user/private-dir/output
https://server.invalid/?t=hidden
"#;
    let (out,count)=scrub(raw,"");
    assert!(count>0&&out.contains("문제 보고"));
    for bad in [".token","SAMPLE_SECRET","short","hidden","phrase","sample-cookie","private","project"]{
        assert!(!out.contains(bad));
    }
}

#[test]
fn reject_headers_without_pixels_and_strip_trailing_bytes(){
    let mut png=tests::make_tiny_png();
    assert!(validated_image(png[..33].to_vec(),AllowedImageFormat::Png).is_err());
    png.extend_from_slice(b"hidden-attachment-data");
    let safe=validated_image(png,AllowedImageFormat::Png).unwrap();
    assert!(!safe.windows(6).any(|v|v==b"hidden"));
    let header=b"RIFF\x16\0\0\0WEBPVP8X\x0a\0\0\0\0\0\0\0\0\0\0\0\0\0";
    assert!(webp::clean(header).is_none());
    let image=image::ImageBuffer::<image::Rgb<u8>, Vec<u8>>::from_pixel(
        MAX_IMAGE_DIM+1,1,image::Rgb([12,34,56]));
    let mut bytes=Cursor::new(Vec::new());
    image.write_to(&mut bytes,ImageFormat::Png).unwrap();
    assert!(validated_image(bytes.into_inner(),AllowedImageFormat::Png).is_err());
}

#[test]
fn webp_static_frame_remains_after_removing_colour_profile(){
    let mut bytes=b"RIFF\x44\0\0\0WEBPVP8X\x0a\0\0\0\x20\0\0\0\x01\0\0\x01\0\0ICCP\x06\0\0\0secret".to_vec();
    // Chromium canvas, opaque 2 by 2 pixels.
    bytes.extend([86,80,56,32,24,0,0,0,48,1,0,157,1,42,2,0,2,0,1,64,38,37,164,0,3,112,0,254,253,54,104,0]);
    let clean=webp::clean(&bytes).unwrap();
    assert_eq!(clean.len(),62);
    assert_eq!(clean[20],0);
    assert!(!clean.windows(6).any(|w|w==b"secret"));
    assert_eq!(webp::clean(&clean).unwrap(),clean);
}

#[test]
fn report_zip_is_bounded_and_new_deliveries_are_single_use(){
    let mut bytes=vec![0u8;MAX_ZIP_BYTES+1024];
    getrandom::fill(&mut bytes).unwrap();
    let image=ValidatedAttachment{zip_name:"attachments/attachment-1.png".into(),bytes};
    assert!(build_report_zip(&json!({}),"",&[image]).is_err());
    let id=crate::auth::random().unwrap();
    assert!(delivery::claim(&id));
    assert!(!delivery::claim(&id));
}
