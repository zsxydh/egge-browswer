# Eggy 浏览器 · 设计文档

版本 v0.1（待审查）· 2026-12-20

---

## 1. 项目定位

做一个**能正常上网的桌面浏览器**，用 Electron 套 Chromium 内核，不改内核源码，只做外壳。

- **是**：一个功能完整的浏览器 —— 打开网页、登录账号、装扩展、存书签、管密码、圆角毛玻璃界面、蛋仔派对风格视觉。
- **不是**：Chromium 源码定制（不做 Edge 那条路）、不是网页套壳玩具（不能只显示一个固定页面）。

设计原则：**内核当黑盒，全部改动落在 Electron 应用层**。这样内核可以跟着 Electron 升级白嫖安全补丁，永远不用维护几十 GB 的 C++ 代码。

---

## 2. 技术选型

| 项 | 选择 | 理由 |
|---|---|---|
| 运行框架 | Electron 稳定版，**锁死具体版本号** | 内核白嫖、生态成熟；锁版本避免 minor 升级改变行为 |
| 内容层 | **WebContentsView** | Electron 30 起 `BrowserView` 已弃用；每个标签独立渲染进程，与 Chrome 标签机制一致 |
| 外壳 UI | 原生 HTML/CSS/JS | 全部界面自己画，不受内核 UI 框架限制 |
| 进程通信 | `contextBridge` 白名单 | 外壳页面永远拿不到 Node 能力，网页更拿不到 |
| 本地数据库 | `better-sqlite3` | 历史记录几万条也不卡；同步、全文检索方便 |
| 打包 | `electron-builder` → NSIS 安装包 + 免安装 zip | Windows 主流分发方式 |

**安全基线（不可妥协）**

```
contextIsolation: true
nodeIntegration: false
sandbox: true          ← 所有网页视图
webSecurity: true
preload 只暴露白名单方法，不接受任意 channel 字符串
```

---

## 3. 架构

### 3.1 进程与层级

```
┌─────────────────────────────────────────────┐
│ 主进程 main                                  │
│  窗口管理 / 标签生命周期 / 会话 / 扩展 / 下载   │
│  书签历史存储 / 密码库 / 同步接口              │
└──────────┬──────────────────────┬───────────┘
           │ IPC                  │ 直接持有对象
┌──────────▼──────────┐  ┌────────▼──────────┐
│ 外壳 renderer        │  │ 内容层             │
│ 标签栏/地址栏/工具栏  │  │ WebContentsView ×N │
│ 书签栏/新标签页/错误页│  │ 每个标签一个        │
└─────────────────────┘  └───────────────────┘
        渲染在下层              渲染在上层
```

**关键层级事实**：`WebContentsView` 作为窗口子视图，**永远绘制在外壳 webContents 之上**。外壳 HTML 的 `z-index` 盖不住它。这一条直接决定了圆角方案（见 4.2）。

### 3.2 目录结构

```
eggy/
├── package.json
├── electron-builder.yml
├── theme/
│   └── theme.json              配色、圆角、文案（唯一改风格入口）
├── assets/
│   ├── ui/                     界面图标
│   ├── logo/                   应用图标、托盘图标
│   └── mascot/                 蛋仔形象、加载动画
└── src/
    ├── main/
    │   ├── index.js            入口、生命周期
    │   ├── window.js           主窗口创建、圆角、最大化处理
    │   ├── tab-manager.js      标签新建/关闭/切换/排序
    │   ├── session.js          persist 分区、UA、权限策略
    │   ├── extensions.js       扩展加载与列表
    │   ├── downloads.js        下载管理
    │   ├── context-menu.js     右键菜单
    │   ├── shortcuts.js        全局与局部快捷键
    │   ├── ipc.js              IPC 路由注册（唯一出口）
    │   ├── store/
    │   │   ├── settings.js
    │   │   ├── bookmarks.js
    │   │   ├── history.js
    │   │   └── vault.js        密码库
    │   └── sync/
    │       ├── provider.js     接口定义
    │       ├── local.js        本地实现（现在用）
    │       └── cloud.js        远程实现（预留空壳）
    ├── preload/
    │   ├── shell.js            外壳安全桥
    │   └── content.js          内容层最小桥（仅注入必需能力）
    └── renderer/
        ├── shell/              标签栏+地址栏+工具栏+书签栏
        ├── newtab/             新标签页
        ├── error/              错误页
        └── login/              登录页
```

### 3.3 IPC 通道命名

统一 `模块:动作`，全部在主进程 `ipc.js` 里集中注册，方便审计。

```
tab:create  tab:close  tab:activate  tab:move  tab:pin
nav:go  nav:back  nav:forward  nav:reload  nav:stop
page:find  page:zoom  page:devtools
ui:state                → 主进程主动推全量状态给外壳
bookmark:list|add|remove|reorder
history:list|search|clear
download:list|pause|resume|open|show
ext:list|load|remove
vault:list|add|update|remove
sync:status|login|logout|pull|push
win:minimize|maximize|close|resize
```

**状态同步采用单向下发**：外壳不自己维护「当前网址/加载进度/标签列表」的真相，一律由主进程 `ui:state` 推送全量快照，外壳只负责渲染。避免两处状态打架。

---

## 4. 窗口与视觉系统

### 4.1 窗口

- `frame: false` + `transparent: true` + `backgroundColor: '#00000000'`
- 外壳根容器 `border-radius: 16px`，窗口圆角由此而来
- 顶部工具栏 `-webkit-app-region: drag`，所有按钮与输入框 `no-drag`
- 自绘窗口控件：最小化 / 最大化 / 关闭（蛋仔化图标）
- 最大化时取消圆角与透明（贴合屏幕边缘，避免屏幕角漏白）
- Windows 上透明无边框窗口**没有系统投影**，需用 `box-shadow` 自绘；同时**失去系统缩放热区**，需自绘 8 向 resize 区（每边 6px，拖动时按方向调 `setBounds`）

### 4.2 内容区圆角（上一版说法的修正）

上一轮我说「用 HTML 四角遮罩盖在内容区上」——**这个不成立**，因为 WebContentsView 绘制在外壳 HTML 之上，遮罩会被它压住。三个可行方案：

| 方案 | 做法 | 效果 | 成本 |
|---|---|---|---|
| **A 内缩留边（推荐）** | 内容区 view 四周内缩 8px，露出的背景是外壳的圆角卡片；view 本身矩形 | 视觉上是「圆角外壳 + 卡片内嵌网页」，很干净，接近 Arc 的观感 | 极低 |
| **B 独立遮罩窗** | 再开一个透明 `BrowserWindow`，只画 4 个角，`setIgnoreMouseEvents(true)` 穿透 | 网页真正带圆角，视觉最完整 | 中：要跟随主窗口移动/缩放/多显示器同步 |
| **C 注入页面 CSS** | 往每个页面注入 `html{border-radius}` | 会破坏不少站点布局 | 不建议 |

**默认走 A，B 作为可选增强（配置项开关）**。如果一定要网页内容真圆角，我再加 B。

### 4.3 主题引擎

所有视觉参数集中在 `theme/theme.json`，运行时读入注入成 CSS 变量。改风格只动这一个文件 + 换 `assets/`。

```json
{
  "color": {
    "primary": "#FFE168",
    "pink": "#FFB6C1",
    "blue": "#87CEEB",
    "cream": "#FFFDF5",
    "text": "#4A3F35",
    "textDim": "#9A8F86"
  },
  "radius": { "window": 16, "tab": 14, "control": 18, "card": 20 },
  "motion": { "hoverScale": 1.06, "easing": "cubic-bezier(0.34,1.56,0.64,1)" },
  "copy": {
    "loading": ["蛋仔正在滚过去…", "正在搬运页面…", "马上就好，别催我"],
    "newtabTitle": "今天想去哪儿逛逛？",
    "searchPlaceholder": "搜点什么，或者输个网址",
    "errorTitle": "这个页面蛋仔滚丢了",
    "errorRetry": "再滚一次",
    "errorHome": "回首页",
    "downloadDone": "东西搬回来了"
  }
}
```

### 4.4 蛋仔元素落点

| 位置 | 处理 |
|---|---|
| 标签栏 | 「蛋形」标签：顶部大弧线、底部收窄、激活态描边；关闭键是小蛋仔 |
| 地址栏 | 软糖质感输入框，18px 圆角，聚焦时轻微膨胀 |
| 加载动画 | 地址栏右侧蛋仔蹦跳 + 文案轮换；加载完成落地小弹一下 |
| 新标签页 | 蛋仔背景插画 + 圆形磁贴快捷方式九宫格 + 中央搜索框 |
| 书签栏 | 小圆点分隔，悬停浮起 |
| 错误页 | 蛋仔摔倒插画 + 重试/回首页 |
| 弹窗/菜单 | 大圆角、弹性出现动画 |

---

## 5. 功能清单与优先级

| 优先级 | 功能 |
|---|---|
| **P0 骨架** | 窗口+圆角、单标签、地址栏导航、前进后退刷新、窗口控件 |
| **P0 核心** | 多标签（新建/关闭/切换/拖拽排序/中键关闭）、加载进度、标题同步、favicon |
| **P1 体验** | `Ctrl+T/W/Tab/1-8/L/F/±/0`、右键菜单、页面内查找、缩放、DevTools、打印、全屏 |
| **P1 数据** | 书签栏 + 书签管理、历史记录、下载管理器、设置页 |
| **P1 系统** | 错误页接管、外部链接唤起、新建窗口、会话持久化 |
| **P2 扩展** | 加载解压扩展/`.crx`、工具栏图标、popup 面板（见风险 R3） |
| **P2 账号** | 登录页 UI、本地账户、`SyncProvider` 接口 |
| **P3 增强** | 无痕窗口、托盘、多主题切换、遮罩窗真圆角、CloudSync |

### 验收标准（P0+P1）

- 打开百度/淘宝/B站/微信网页版，登录态可保持，关掉重开不掉
- 连开 20 个标签不卡、内存可回收
- 快捷键与 Chrome 行为一致
- 书签 5000 条、历史 5 万条下列表不卡顿

---

## 6. 数据模型（本地）

存放位置：`app.getPath('userData')` → `%APPDATA%\eggy\`

```
eggy/
├── settings.json        设置项，明文
├── bookmarks.json       书签树
├── history.db           SQLite：history、favicon、downloads
├── vault.bin            密码库，加密
└── session/             Chromium 会话分区
```

**密码库加密（零知识准备）**

```
用户主密码
  → PBKDF2-SHA256（10 万次迭代，随机 salt）
  → 主密钥（仅内存）
  → AES-256-GCM 加密每条凭据
  → vault.bin
```

`vault.bin` 里连站点域名都是密文。Windows 上再用 `safeStorage`（DPAPI）包一层，绑定当前系统账户，拷走文件也解不开。**忘记主密码 = 数据无法恢复**，这是零知识方案的必然代价，登录页要写明。

---

## 7. 账号与同步

### 7.1 区分两件事（这是上一轮讨论的结论，固化进文档）

| 类型 | 用途 | 需要服务器 |
|---|---|---|
| 网页登录 | 在网站上登录，浏览器记住 Cookie 和密码 | **不需要** |
| 浏览器账号（Eggy ID） | 跨设备同步书签/历史/密码/设置 | 需要 |

**没有服务器，浏览器依然是完整可用的浏览器。** 所以账号做成「后接式」，不阻塞主线开发。

### 7.2 接口设计

```js
// src/main/sync/provider.js
class SyncProvider {
  async getStatus() {}        // { loggedIn, cloud, user }
  async login(cred) {}        // { id, name, avatar }
  async logout() {}
  async pull(cursor) {}       // { items[], cursor }
  async push(changes) {}      // { applied[], conflicts[] }
  on(event, cb) {}            // 'change' | 'authState'
}
```

- `LocalSync`：用户名只存本机用于区分多用户配置，`cloud: false`，所有方法本地读写，`login` 立即成功。
- `CloudSync`：同一接口，接 Workers。**UI 一行不用改。**

界面表现：登录入口始终存在；本地模式下显示「本机账户 · 云同步未开启」，同步开关置灰并标注「即将开放」。

### 7.3 CloudSync 预留方案（暂不实施）

| 组件 | 用途 |
|---|---|
| Workers | `/auth/register` `/auth/login` `/sync/pull` `/sync/push` |
| D1 | `users`、`devices`、`items` |
| KV | token、同步游标 |
| R2 | 加密密码库整体备份 |

```sql
users  (id, email, pwd_hash, kdf_salt, created_at)
devices(id, user_id, name, last_seen, cursor)
items  (id, user_id, type, payload, updated_at, rev, deleted)
```

`items` 单表，`type` ∈ `bookmark|history|password|setting`，`payload` 为客户端加密密文，`rev` 做增量同步与冲突合并（同记录取 `updated_at` 较新者，冲突留副本）。

**服务器永远拿不到明文密码**，Workers 只做搬运。注意免费版单请求 CPU 时间约 10ms 量级——同步 API 够用，加密计算留在客户端正好。

---

## 8. 兼容性策略

**UA 伪装**：默认 UA 含 `Electron/x.x`，部分站点会判定「不支持」或降级。启动时把 UA 改成标准 Chrome UA（保留 `Chrome/xxx.0.0.0` 与 `Safari/537.36`，剥掉 Electron 标识与 `eggy/x.x`），并随 Electron 内核版本同步更新。对外它就是一个 Chrome。

**其他**：
- 关闭 `webSecurity` 的诱惑——永久保持 `true`
- 权限请求（摄像头、麦克风、通知、地理位置、剪贴板）统一走主进程 `setPermissionRequestHandler` 白名单，默认静默拒绝并给界面提示
- 站点隔离、CSP 全部保持 Electron 默认（即 Chromium 默认），不做削弱

---

## 9. 已知边界与风险

| 编号 | 问题 | 影响 | 应对 |
|---|---|---|---|
| R1 | **DRM 加密流媒体不可用** | Netflix、部分会员片源无法播放。Electron 不带 Widevine | 无解（除非换原生 Chromium）。文档与关于页明示 |
| R2 | 部分网站主动探测自动化/非标准客户端 | 极少数站点弹「浏览器不支持」 | UA 伪装 + 必要时调整 Client Hints；留白名单机制逐个处理 |
| R3 | **扩展 popup 面板不会自动渲染** | `chrome.action` 的弹出界面 Electron 不提供，需自建窗口加载 `popup.html` | P2 阶段实现「扩展面板宿主窗口」；先保证扩展在后台正常工作 |
| R4 | MV3 service worker 生命周期 | 部分 MV3 扩展的后台逻辑可能被提前回收 | 记录已知不兼容扩展清单 |
| R5 | 透明无边框窗口无系统投影 / 缩放热区 | 视觉与手感不如原生 | 自绘 shadow + 自绘 8 向 resize |
| R6 | 多显示器 DPI 缩放变化 | 遮罩窗（若启用方案 B）位置漂移 | 监听 `display-metrics-changed` 重算 |
| R7 | 主密码遗忘不可恢复 | 用户数据永久丢失 | 登录页强提示 + 导出加密备份 |
| R8 | Electron 版本升级带来行为变化 | 偶发回归 | 锁版本；升级走单独分支验证 |

---

## 10. 图标资源规范

请按此结构提供（`assets/` 下）：

```
assets/
├── ui/          24px 与 48px 各一套，PNG 透明底，或 SVG（优先 SVG，可随主题变色）
│   ├── back.svg  forward.svg  reload.svg  stop.svg  home.svg
│   ├── close.svg  minimize.svg  maximize.svg  restore.svg
│   ├── newtab.svg  menu.svg  more.svg  settings.svg
│   ├── search.svg  star.svg  star-filled.svg
│   ├── bookmark.svg  history.svg  download.svg  extension.svg
│   ├── private.svg  mute.svg  sound.svg  lock.svg  globe.svg
├── logo/
│   ├── logo.png      512×512
│   ├── logo-256.png  256×256（安装包）
│   └── tray.png      64×64（托盘，可选）
└── mascot/
    ├── idle.png  loading.gif  empty.png  error.png  success.png
```

**命名必须与上表一致**，代码按名字自动挂载。缺图不阻塞——先用内置占位图，补齐后直接替换。

**格式建议**：界面图标优先 SVG（单色、跟随主题色）；蛋仔形象用 PNG 透明底，`@2x` 分辨率（如 128px 素材显示为 64px）。

---

## 11. 里程碑

| 阶段 | 交付 | 可验证结果 |
|---|---|---|
| **M0** | 项目脚手架、窗口、圆角、单标签、地址栏导航 | `npm run dev` 能打开网页并正常导航 |
| **M1** | 多标签、快捷键、右键菜单、加载状态、favicon | 当浏览器日常使用不别扭 |
| **M2** | 书签、历史、下载、查找、缩放、错误页、新标签页、设置 | 与 Chrome 常规功能对齐 |
| **M3** | 主题引擎、图标接入、蛋仔视觉与动效、文案系统 | 外观完成，可交付看图 |
| **M4** | 扩展加载、登录页、本地账户、SyncProvider | 功能收口 |
| **M5** | 打包安装包、自动更新（可选） | 能给他人安装 |
| **M6** | CloudSync（可选） | 跨设备同步 |

M0–M1 是地基，之后每个阶段都能单独跑起来看效果。

---

## 12. 需要你确认的问题

1. **内容区圆角**：走方案 A（外壳圆角 + 内容留边，零成本），还是加方案 B（独立遮罩窗做真圆角，多一层复杂度）？
2. **窗口透明毛玻璃**：要不要做亚克力模糊？（Windows 上透明窗会丢系统投影，需自绘）
3. **历史记录**：用 SQLite（推荐，量大不卡）还是 JSON（简单但几万条会卡）？
4. **默认搜索引擎 / 主页**：百度、Bing，还是自建的新标签页做首页？
5. **无痕窗口**：这一版要不要？
6. **扩展 popup 面板**：P2 实现，还是先只保证扩展后台生效、UI 后补？
7. **托盘 + 全局快捷键**：需要吗？
8. **打包**：要 NSIS 安装包还是免安装 zip，或两者都要？
9. **应用名 / 安装标识**：叫 `Eggy` 还是中文名？安装包内标识建议纯英文（`eggy`）。
10. **多主题**：只做蛋仔一套，还是预留切换能力（换配色即换肤）？

---

确认或修改以上内容后，我从 M0 开始写代码。
