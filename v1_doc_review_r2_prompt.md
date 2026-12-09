你是 Sirius 1.0 文档 R2 独立复审 worker，模型应与主会话相同。只读被审文档/代码，只允许修改审核文件；不得改其他文档或代码。

仓库 /Users/mac/Documents/Dev/galley。完整阅读 docs/v1.0/ 下 PRD、UI、技术、测试、TASK、验收、README 和现有 document_review，尤其保留 R1。必要时对照真实代码。

R1 总体 FAIL，要求逐项验证 P0-01～07、P1-01～05 是否关闭：
1. 创建/单次追加10..200，累计可>200，DB技术极值不冲突。
2. objective extend/resume/stop 允许状态、新API、迁移状态条件、原子预留、崩溃点和幂等恢复可执行。
3. objective严格标签解析不改变time；runner→IPC→judge链路明确。
4. 首轮/续跑 assistant goal_id/seq传播，费用三态、应计费turn、真实0/重复/溢出明确。
5. 同一V1.0 manifest先旧通道后新通道，真实升级、后续升级隔离验证、凭据/失败处理。
6. 043整体失败回滚且不启动半迁移；PRD/技术/验收一致。
7. goal_prompts纳入品牌范围；TASK ownership/依赖/单项≤200行≤5文件且路径真实。
另查新引入的逻辑矛盾、不可实现契约、缺失PRD追踪。不要为通过降低标准，也不要把实现阶段尚未测试误判为文档FAIL；文档应如实待执行。

输出：实际计算六份被审文档SHA-256（PRD/UI/技术/测试/TASK/验收），记录模型和日期；逐项给R1问题CLOSED/OPEN及证据；按产品经理/UX/架构师/测试/PMO/验收角色分别VERDICT；最后总体VERDICT。只有全部必审项PASS才总体PASS。若FAIL，按P0/P1给具体文件章节和可执行修改要求。

把完整 R2 用 file_write mode=append 追加到：
/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_document_review_20261026_V1.md
禁止覆盖R1，禁止在review以外写文件。完成后回复总体结论。
