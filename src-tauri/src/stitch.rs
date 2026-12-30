use png::{BitDepth, ColorType, Decoder, Encoder};
use std::io::{Cursor, Write};

// CDP 可能为纯色页面输出 RGB、为有透明区域的页面输出 RGBA。
// 逐行写入同一条 PNG 数据流，避免分配整张长图的像素缓冲。
pub fn join(tiles: Vec<Vec<u8>>, width: u32, height: u32) -> Result<Vec<u8>, String> {
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > 128_000_000 {
        return Err("长图尺寸超出限制，请拆分文档。".into());
    }
    let error = |e: png::EncodingError| format!("长图编码失败：{e}");
    let mut bytes = Vec::new();
    let mut encoder = Encoder::new(&mut bytes, width, height);
    encoder.set_color(ColorType::Rgba);
    encoder.set_depth(BitDepth::Eight);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header().map_err(error)?;
    let mut stream = writer.stream_writer().map_err(error)?;
    let mut rows = 0;
    let mut rgba = vec![255; width as usize * 4];
    let decode = |e: png::DecodingError| format!("长图分片读取失败：{e}");
    for tile in tiles {
        let mut reader = Decoder::new(Cursor::new(tile))
            .read_info()
            .map_err(decode)?;
        let info = reader.info();
        let color = info.color_type;
        if info.width != width
            || info.height > height - rows
            || info.interlaced
            || info.bit_depth != BitDepth::Eight
            || !matches!(color, ColorType::Rgb | ColorType::Rgba)
        {
            return Err("长图分片尺寸或颜色格式异常。".into());
        }
        while let Some(row) = reader.next_row().map_err(decode)? {
            let data = if color == ColorType::Rgb {
                let (pixels, _) = rgba.as_chunks_mut::<4>();
                let (colors, _) = row.data().as_chunks::<3>();
                for (pixel, rgb) in pixels.iter_mut().zip(colors) {
                    pixel[..3].copy_from_slice(rgb);
                }
                &rgba[..]
            } else {
                row.data()
            };
            stream.write_all(data).map_err(|e| e.to_string())?;
            rows += 1;
        }
        reader.finish().map_err(decode)?;
    }
    if rows != height {
        return Err("长图内容不完整，请重试。".into());
    }
    stream.finish().map_err(error)?;
    writer.finish().map_err(error)?;
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tile(color: ColorType, data: &[u8]) -> Vec<u8> {
        let mut output = Vec::new();
        let mut encoder = Encoder::new(&mut output, 1, 1);
        encoder.set_color(color);
        encoder
            .write_header()
            .unwrap()
            .write_image_data(data)
            .unwrap();
        output
    }

    #[test]
    fn preserves_pixels_and_rejects_incomplete_capture() {
        let top = tile(ColorType::Rgb, &[255, 0, 0]);
        let bottom = tile(ColorType::Rgba, &[0, 0, 255, 128]);
        assert!(join(vec![top.clone()], 1, 2).is_err());
        assert!(join(vec![top.clone()], 2, 1).is_err());
        let image = join(vec![top, bottom], 1, 2).unwrap();
        let mut reader = Decoder::new(Cursor::new(image)).read_info().unwrap();
        let mut pixels = [0; 8];
        reader.next_frame(&mut pixels).unwrap();
        assert_eq!(pixels, [255, 0, 0, 255, 0, 0, 255, 128]);
    }
}
