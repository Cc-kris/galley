你是 Sirius 1.0 的独立文档审核 worker。必须完整阅读以下文件与实际仓库相关代码后再审，不得凭文件名或摘要猜测：

仓库：/Users/mac/Documents/Dev/galley
PRD：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0-rename-and-goal.md
UI：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_ui_brief_20261026_V1.md
技术：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_technical_design_20261026_V1.md
测试：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_test_cases_20261026_V1.md
任务：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_task_list_20261026_V1.md
验收：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_acceptance_20261026_V1.md
审核输出（已存在，替换 PENDING 块，写 R1）：/Users/mac/Documents/Dev/galley/docs/v1.0/v1.0_document_review_20261026_V1.md

审核规范必须读：/Users/mac/Library/Application Support/app.galley/managed-ga-state/memory/project_document_review_sop.md

角色要求：产品经理审 PRD/验收；UI 设计专家审 UI；资深架构师审技术；技术文档工程师审技术；QA 审测试/验收；项目管理专家审任务清单（含依赖、估算和文件冲突）。可在同一文件中分节给出所有角色结论，但每个必审文档必须有对应角色明确 VERDICT: PASS 或 FAIL。

重点交叉检查：
1. 是否完整覆盖 PRD，时间维度是否真的不变，目标维度是否绝无无上限绕过。
2. 当前 Goal 是 Rust core/src/goal_engine.rs + 039_goal_v2，而非旧 Python/hive；新字段/API/迁移是否符合真实代码与 SQLite 限制。
3. 状态优先级、首轮、continuation 计数、原子并发、达上限追加、暂停重启、手动停止是否无矛盾。
4. 当前遥测无费用字段；费用设计是否诚实且可实现，不用 token 估算。
5. 品牌是否误改 app.galley/用户数据/开源署名；更新双通道顺序是否可执行。
6. UI 是否有至少2个真实参考、tokens、完整状态/截图/键盘/多尺寸，并和技术口径一致。
7. 测试与验收是否覆盖所有 PRD checkbox、P0、异常、真实升级与证据，不把未执行写成通过。
8. TASK 每项是否 <=200 行且 <=5 文件、依赖正确、可并行任务无文件冲突；任何超门禁项必须 FAIL 并写明。
9. 文档间数字、名词、路径、API 字段、状态文案是否一致；链接是否存在。
10. 找出具体逻辑漏洞，不要只做格式审查。按 P0/P1/P2 排序，给出文件+章节+修改建议+风险。

输出格式：先写审核时间、模型、被审文件绝对路径和各自 SHA-256（实际计算）；再按角色/文档写 VERDICT、问题清单与修改要求；最后写总体 VERDICT（所有必审项 PASS 才总体 PASS）及 R2 触发条件。若任何 P0 或跨文档矛盾则 FAIL，禁止为求通过降低标准。

权限边界：只修改上述 document_review 文件，不修改其他文档、代码、git 或远端。完成后回复审核文件路径和总体结论。
