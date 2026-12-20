# reading-companion

基于 [`zhaohongxuan/obsidian-weread-plugin`](https://github.com/zhaohongxuan/obsidian-weread-plugin)（`v3.8.1`，MIT License）进行二次开发的读书辅助插件。

## 当前状态

- 阶段：已确定二次开发基线，待体验原版 `3.8.1` 后明确具体改动点
- 仓库可见性：公开（Public）
- 上游基线：`zhaohongxuan/obsidian-weread-plugin` tag `3.8.1`（commit `2ce79bee582926bb5e39758df753c1266fee0326`）

## 核心场景与待优化方向

日常在网页端或手机端微信读书阅读时，读到有感触的片段会写下想法/留言，希望趁热和人探讨或让 AI 接住话题，避免过段时间忘记。拟围绕以下方向改造：

1. **增量「新鲜想法」检测**：按处理游标只筛选最近新写下的想法与留言。
2. **上下文自动拼装**：将新想法、对应原文划线、章节信息以及同划线下的公众想法（Agent API `/book/readreviews`）打包为可直接讨论的上下文。
3. **AI 对谈与追问入口**：在 Obsidian 内针对单条新想法发起讨论、追问或剧情延伸。
4. **对谈结果回写笔记**：将讨论整理后回写至对应书籍的 Markdown 笔记。

## 开源协议说明

上游项目采用 MIT License（`Copyright (c) 2021 jsonmartin`）。导入上游源码进行二次开发时，将完整保留原 `LICENSE` 文件与版权声明，并修改插件 `manifest.json` 中的 `id` 和 `name` 以区分原插件。
