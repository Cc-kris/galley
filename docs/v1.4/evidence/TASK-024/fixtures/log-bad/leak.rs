pub fn run(token: &str, cfg: &Cfg) {
    log::info!("channel start with token {}", token);
    eprintln!("vault password={}", cfg.password);
}
