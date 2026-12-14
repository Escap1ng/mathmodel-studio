# Vendor 记录

本目录的技能内容来自 [`Escap1ng/math-modeling-skill`](https://github.com/Escap1ng/math-modeling-skill) **v3.4.1**（MIT），位于 `math-modeling-helper/`。它取代了早先从 `Escap1ng/mathmodel-kit` v2.0.1 引入的 `mathmodel-*` 七包，旧包已整体移除。这些文件按 MIT 保留原许可与署名；本仓库整体以 AGPL-3.0-only 分发，不改变本目录文件原有的许可。

## 来源

| 项 | 值 |
|---|---|
| 上游仓库 | `Escap1ng/math-modeling-skill` |
| 版本 | `3.4.1`（tag `v3.4.1`） |
| commit | `4727d4c41fd5e6e607b3f47b60cab0fd7695f508` |
| 许可 | MIT（见 `math-modeling-helper/LICENSE`） |
| 取得方式 | 按 tag 从 raw.githubusercontent.com 下载各文件；文本文件以 `git hash-object` 与上游 tree blob 哈希逐一核对一致 |
| 上游形态 | 单文件技能：`SKILL.md` 的 frontmatter `name: math-modeling-helper`，附中英文 README、许可与 README 配图 |

## 为什么要 vendor 而不是引用

桌面端要在本机双击即用，不能假设用户先装了另一个仓库。同时 `skills/` 必须保持**可被 Claude Code 等宿主直接使用**——复制 `math-modeling-helper/` 即可，不改写条文。

## 引入规则

1. `math-modeling-helper/` 整目录原样复制（`SKILL.md`、`README.md`、`README.en.md`、`LICENSE`、`assets/`），不改写条文；上游改动走显式的 re-sync 提交，每次在下面的表格加一行。
2. `SKILL.md` 的 YAML frontmatter 保持 [Agent Skills 规范](https://agentskills.io/specification)合法：`name` 与目录名 `math-modeling-helper` 同名，`description` 为触发语。
3. 上游当前没有可执行脚本与 CLI，只有文档与代码模板；若以后出现脚本，runtime 只用 subprocess 调用并按退出码判定，不 `import` 技能内部函数。
4. 当前一键流水线尚未调用本技能。

## re-sync 记录

| 本仓库日期 | 上游版本 | 上游 commit | 差异 |
|---|---|---|---|
| 2026-12-14 | 3.4.1 | `4727d4c41fd5e6e607b3f47b60cab0fd7695f508` | 以 math-modeling-skill v3.4.1 单文件技能替换旧 mathmodel-kit v2.0.1 七包，无改写 |

## 旧上游记录（mathmodel-kit，已停用）

| 本仓库版本 | 上游版本 | 上游 commit | 差异 |
|---|---|---|---|
| M1 首次 vendor | 2.0.1 | `220175596d0cc9e4a767a610f2384cb60429967c`（tag 对象 `5ec0e46`） | 首次 vendor，无改动 |
| 后续同步 | 2.0.1 + `3e23952` | `3e23952c4af1c354ff7ce4565b3138bf0eb6ae29` | 同步预测题数据角色门禁（7 个 SKILL/文档文件），无代码改动 |
