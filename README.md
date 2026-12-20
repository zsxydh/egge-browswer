# Eggy 浏览器

基于 Electron 的定制浏览器外壳：**不改 Chromium 内核**，所有改动都在应用层。

## 现在有什么

- 多标签页（新建 / 关闭 / 切换 / 拖拽排序 / 中键关闭 / 右键菜单）
- 地址栏（网址与搜索词自动判别、历史建议、安全状态图标）
- 前进 / 后退 / 刷新 / 停止 / 主页、加载进度、蛋仔加载动画
- 书签栏 + 书签页、历史记录、下载管理器、扩展加载、设置页
- 页面内查找、缩放、DevTools、打印、原生右键菜单
- Chrome 同款快捷键
- 无边框透明窗口 + 圆角 + 主题变量驱动的外观
- 自定义 `eggy://` 协议承载所有内部页面
- 本机账户 + `SyncProvider` 接口（云同步留位）
- GitHub Actions 自动构建 Windows 安装包

## 开发

```bash
npm install
npm run dev
```

## 打包

```bash
npm run dist      # 生成 NSIS 安装包 + 免安装 zip，输出到 dist/
```

CI 在 `.github/workflows/build.yml`：推送到 `main` 或打 `v*` 标签会自动构建并上传产物。

## 目录

```
src/main/        主进程：窗口、标签、会话、扩展、存储、同步
src/preload/     外壳安全桥（只暴露白名单方法）
src/renderer/    外壳 UI（shell/）与内部页面（pages/）
theme/theme.json 唯一改风格的入口：配色、圆角、动效、文案
assets/          图标、Logo、蛋仔形象
```

## 图标

把图标按 `1-用途.png`（彩色）/ `0-用途.png`（单色）丢进 `assets/ui/`，无需改代码。
完整清单见 `assets/ui/README.md`。缺图时使用内置矢量占位图标。

## 内部页面

| 地址 | 页面 |
|---|---|
| `eggy://newtab` | 新标签页 |
| `eggy://settings` | 设置 |
| `eggy://history` | 历史记录 |
| `eggy://bookmarks` | 书签 |
| `eggy://downloads` | 下载 |
| `eggy://extensions` | 扩展程序 |

内部页面通过 `eggy://<host>/api/*` 拿数据，不依赖 preload，网页里也拿不到任何 Node 能力。

## 已知限制

- **DRM 加密流媒体不可用**（Netflix、部分会员片源）：Electron 不带 Widevine，无解
- 扩展的 `chrome.action` 弹出面板暂无宿主窗口；扩展注入脚本与拦截功能正常
- 透明无边框窗口在 Windows 上没有系统投影，缩放热区是自绘的
- 如果 Electron 版本支持 `View.setBorderRadius`，内容区会走真圆角；否则回退成外壳圆角 + 内容留边

## 数据位置

`%APPDATA%\Eggy\`：`settings.json`、`bookmarks.json`、`history.json`、`downloads.json`、`account.json`、`extensions/`
