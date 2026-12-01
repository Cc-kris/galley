pub fn run(token: &str, cfg: &Cfg) {
    log::info!("channel start with token {}", redact_credentials(token, &[]));
    eprintln!("vault password={}", mask_secret(&cfg.password));
    // log-allow: secretCount is a counter, not a credential value
    log::debug!("loaded {} entries", cfg.secretCount);
}
