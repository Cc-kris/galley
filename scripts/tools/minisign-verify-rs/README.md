# msverify — 用 tauri-plugin-updater 同款 minisign 实现验签

`scripts/check-update-channel.mjs` 只校验结构（signature 是内联 base64、URL 可达），
不解 Ed25519 签名。要真正验签用这个 Rust 小工具：

```bash
cd scripts/tools/minisign-verify-rs
cargo build --release
./target/release/msverify <pub.key> <platform.sig> <artifact>
# SIGNATURE OK / SIGNATURE FAILED
```

`<pub.key>` 是 core/tauri.updater.generated.conf.json 里 `plugins.updater.pubkey`
做 base64 解码后的两行文本（untrusted comment + base64 公钥）。
`<platform.sig>` 是把 latest.json 里 `platforms.<k>.signature` 做 base64 解码后落盘的文本，
也可以直接用 release 资产里的 `.sig` 文件（tauri 上传的就是 base64 文本，工具会自动识别）。

注意：不要用 Homebrew 的 `minisign` CLI 验 tauri 的产物，它会报
`Signature verification failed` / `Untrusted signature comment too long`，
即使产物本身合法（已用官方 CI 的 v1.0.1 对照确认过）。
