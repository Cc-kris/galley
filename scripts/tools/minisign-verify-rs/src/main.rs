use minisign_verify::{PublicKey, Signature};
use std::path::Path;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() < 4 {
        eprintln!("usage: msverify <pub.key> <file.sig> <file>");
        std::process::exit(2);
    }
    // .sig 在产物目录里是 base64 文本，若解码后是 minisign 文本则先解码
    let raw = std::fs::read(&a[2]).unwrap();
    let text = String::from_utf8(raw.clone()).unwrap_or_default();
    let sig_text: String = if text.starts_with("dW50cnVzdGVk") {
        // base64 包裹的 minisign 文本
        String::from_utf8(b64decode(text.trim().as_bytes())).unwrap()
    } else {
        text
    };
    let pk = PublicKey::from_file(Path::new(&a[1])).expect("bad pubkey");
    let sig = Signature::decode(&sig_text).expect("bad sig");
    let data = std::fs::read(&a[3]).unwrap();
    match pk.verify(&data, &sig, false) {
        Ok(()) => {
            println!("SIGNATURE OK  ({})", a[3]);
            println!("  trusted: {}", sig.trusted_comment());
        }
        Err(e) => {
            eprintln!("SIGNATURE FAILED: {:?}", e);
            std::process::exit(1);
        }
    }
}

fn b64decode(s: &[u8]) -> Vec<u8> {
    fn v(c: u8) -> u8 {
        match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => 0,
        }
    }
    let mut out = Vec::new();
    let mut buf = 0u32;
    let mut bits = 0;
    for &c in s {
        if c == b'=' || c == b'\n' || c == b'\r' { continue; }
        buf = (buf << 6) | v(c) as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    out
}
