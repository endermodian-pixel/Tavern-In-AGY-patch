# TavernInAGY 补丁：第三方资源加载 + MVU 卡片互动 + 预设锁定修复

适用于 `TavernInAGY v0.10.0`（已测试可干净应用到 `v0.10.0` tag 及上游 `main` `b268809`）。

这是一个**源码补丁包**，不包含 TavernInAGY 本体代码。补丁以标准 unified diff 形式提供于：

- `patches/tavern-in-agy-v0.10.0-mvu-3p.patch`
- `apply-patch.mjs`：一键应用 / 回滚 / 构建 / 安装脚本

## 修复内容

### 1. 第三方角色卡资源加载（CSP / 沙箱）

- **CSP 具体域名放行**：为角色卡/预设/世界书/正则/助手脚本里出现的外部资源提取具体 origin，并写入 MCP App 的 `resourceDomains`（按宿主 CSP 约定负责脚本/样式/图片/字体/媒体）；`connectDomains`（fetch/XHR/WS）仍只保留静态公共 CDN 白名单，避免不可信卡片外泄剧情/状态数据。新增 `*.r2.dev`、`*.r2.cloudflarestorage.com`、`*.imgckr.com`、`*.xieka.icu`、`*.jurieo.com`、`*.pages.dev`、`*.workers.dev`、`*.github.io`、`esm.run`、`cdn.skypack.dev`、`at.alicdn.com`、`fontsapi.zeoseven.com` 等常用源（只写具体域名，不写裸协议源，避免被宿主丢弃）。
- **协议相对链接识别**：识别 `href="//..."`、`src="//..."`、`url(//...)` 形式的外链域名，同时避免把 JS 注释里的 `//` 误判为外链。
- **`no-referrer` meta**：宿主页面与沙箱均带 `no-referrer`，减少图床/字体防盗链问题。
- **Blob 动态 import 兼容**：宿主 CSP 的 `script-src` 不允许 `blob:`，沙箱把 `URL.createObjectURL` 产生的 Blob 模块记录下来，`import(blobUrl)` 改为内联 `<script type="module">` 执行，解决 `Failed to fetch dynamically imported module: blob:https://...`。
- **Vue 3 全局自动加载**：当卡片 HTML/Blob 远程模块引用全局 `Vue` 时，自动从 jsDelivr 加载 `vue.global.prod.js` 并等待就绪，解决 `Vue is not defined`。
- **外链 ESM / SPreset / mvu_zod 兼容**（合并自早期补丁 01/02）：
  - 顶层 `import ... from 'https://...'` 不再被静默删空，改为运行时 `import(url)`，传统脚本自动降级 `<script src>` 加载；
  - 父窗口与沙箱共享 `SillyTavern.extensionSettings`，补齐 `$`/`jQuery`/`_`/`YAML` 与 `TavernHelper` 桥接；
  - `window.z` 补 `z.z` / `z.default` 自引用及 Zod v3→v4 常用别名；`mvu_zod.js` 自动接入原生 MVU Zod 校验；补齐 `window.parent.Mvu` 与 `Mvu.reloadInitVar(draft)`。

### 2. 预设切换后仍沿用旧预设格式（预设锁定）

- 在 `assembleSessionStart` / `assemblePreInvocation` 的注入内容末尾追加「当前预设锁定 · 最高优先级」提示，强制只遵循当前预设；旧预设（如「我即浪潮」）的提示词、身份自称、标签与输出格式全部作废。
- 续写历史（`resumedStoryBlock`）里旧预设残留的 `<wave_plan>...</wave_plan>` / `<wave_options>...</wave_options>` 等包裹标签会在当前预设不使用它们时自动剥离。

### 3. 开场白脚本 `$$` 被破坏（正则引擎语义）

- TavernInAGY 的正则替换引擎此前把 `replaceString` 里的 `$$` 按 JS 原生替换模板折叠成 `$`，但 SillyTavern 实际是用回调函数替换，不会转义 `$$`。
- 《魔法少女MVU测试》等卡的开场白 HTML 脚本里有几十处 `var $$ = function(...)`（`querySelectorAll` 辅助函数），被折叠后变成重复声明 `var $`，`bindEvents()` 直接抛 `querySelectorAll is not a function`，缔约书封签、填表、铸印按钮全部失效。
- 现在仅解析 `{{match}}`、`$0`~`$n`、`$<name>`，其余 `$` 序列（`$$`、`$&` 等）原样保留，对齐 SillyTavern 语义。

### 4. 助手脚本 MVU 面板无法挂载（`#chat` 兼容宿主）

- 卡片的立绘状态栏、事件推进器、NPC 控制台等助手脚本都会往父页面寻找 `#chat .mes .mes_block` 挂载面板；TavernInAGY 用 React 渲染楼层，没有这套 DOM，导致脚本静默跳过挂载，进入游戏后 MVU 面板完全不出现。
- 现在在聊天流底部提供一个 `#chat > .mes > .mes_block` 兼容宿主：
  - 状态栏（`#xysb-root`）、事件推进器按钮/浮窗、NPC 控制台按钮均可正常挂载；
  - `.mes_text` 隐藏，同时把最新正文中的图片 URL 镜像进去，供状态栏读取立绘；
  - 助手脚本运行器重载时通过 `tavern-helper-reset` 事件清理旧挂载节点，避免重复或残留。

## 使用方法

需要本机已安装 Git（`git apply`）与 Node.js 18+。

```bash
# 一键打补丁 + 构建 + 安装到 Antigravity 插件目录
node apply-patch.mjs "你的/Tavern-In-AGY/源码目录" --build --install

# 只打补丁，稍后自己构建
node apply-patch.mjs "你的/Tavern-In-AGY/源码目录"

# 回滚补丁
node apply-patch.mjs "你的/Tavern-In-AGY/源码目录" --revert
```

也可以手动应用：

```bash
git apply patches/tavern-in-agy-v0.10.0-mvu-3p.patch
npm run build
node scripts/install-plugin.mjs --skip-build
```

## 生效步骤

1. 在 Antigravity 中关闭右侧 **TavernInAGY** 侧边栏标签页（点 `×`）；
2. 在 **MCP Servers** 设置中重启 `tavern-in-agy`（或重启 AGY 窗口）使最新 CSP 生效；
3. 重新打开侧边栏与角色卡即可。

## 涉及文件

- `src/agy/mcp-server.ts`
- `src/core/card-parser.ts`
- `src/core/regex-engine.ts`
- `src/core/prompt-assembler.ts`
- `src/ui/App.tsx`
- `src/ui/MvuZodRuntimeHost.tsx`
- `src/ui/sandbox-shim.ts`
- `src/ui/styles.css`
- `src/ui/index.html`
- `tests/audit-fixes.test.ts`
- `tests/external-links-patch.test.ts`
