# reading-companion

基于 [`zhaohongxuan/obsidian-weread-plugin`](https://github.com/zhaohongxuan/obsidian-weread-plugin)（`v3.8.1`，MIT License）进行二次开发的 Obsidian 微信读书伴读插件。

## 已实现功能

在保留上游 `3.8.1` 全部同步、书架、统计、收藏与分享卡片能力的基础上，新增 `src/companion/` 伴读模块：

1. **增量「新鲜想法」检测**（`src/companion/tracker.ts`、`src/companion/thoughtScanner.ts`）
   - 自动扫描最近更新的微信读书笔记本，拉取新写下的个人想法与留言。
   - 按时间窗口（默认最近 7 天，填 `0` 为不限）和已对谈状态过滤，避免重复打扰。
   - 支持「仅看未对谈」开关与手动「标记已对谈 / 取消已对谈」。
2. **上下文与公众想法自动拼装**（`src/companion/contextBuilder.ts`）
   - 自动拼装书名、作者、章节、原文划线、你的想法。
   - 支持通过 Agent API（`/book/readreviews`）按需拉取同一划线下的高赞其他读者想法。
   - 支持「复制上下文」一键复制到剪贴板，未配置 AI API Key 时也可直接丢给外部 AI 聊。
3. **内置 AI 伴读多轮对谈**（`src/companion/aiClient.ts`、`src/companion/companionModal.ts`）
   - 兼容任意 OpenAI `/chat/completions` 接口（可在设置页配置 Base URL、API Key、模型名与系统提示词）。
   - 默认系统提示词以「读过同一本书的朋友」口吻接话并自然抛出 1 个追问。
   - 提供左侧 Ribbon 图标入口与命令 `打开新鲜想法伴读`（`open-reading-companion`）。
4. **对谈结果回写读书笔记**（`src/companion/noteWriter.ts`）
   - 将原文划线、你的想法、公众想法与 AI 对谈整理为 Obsidian Callout（`> [!quote] 伴读对谈 · ...`）。
   - 支持「追加到原书籍笔记」（未找到原笔记时自动转为独立对谈笔记）和「写入独立对谈笔记」两种模式。
   - 写入成功后自动将该条想法标记为已对谈。

## 本地构建与测试

```bash
npm ci
npm run build
node --test tests/readingCompanion.mjs
```

构建产物位于 `dist/`（含 `main.js`、`manifest.json`、`style.css`）。安装到 Obsidian 插件目录 `.obsidian/plugins/reading-companion/` 时，请将 `style.css` 重命名为 `styles.css`（Obsidian 插件规范文件名）。

插件 `manifest.json` 已使用独立身份 `id: "reading-companion"`，可与原版 `obsidian-weread-plugin` 并存，互不覆盖。

## 开源协议与致谢

- 上游项目：[zhaohongxuan/obsidian-weread-plugin](https://github.com/zhaohongxuan/obsidian-weread-plugin)（tag `3.8.1`，commit `2ce79bee582926bb5e39758df753c1266fee0326`）
- 本仓库完整保留原 [LICENSE](LICENSE)（MIT License，`Copyright (c) 2021 jsonmartin`）。
- 原上游仓库说明留档于 [UPSTREAM_README.md](UPSTREAM_README.md)。
