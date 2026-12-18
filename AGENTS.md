# DStatus 前台主题开发目录（给开发主题的 agent 读）

你在做一个 **DStatus 前台主题**：一整套自己设计的访客前端，替换 DStatus 默认的访客首页、节点详情页（可选再加网络质量页）。布局、组件、样式、交互全部由你决定，用不用前端框架都行。产物是一个 zip，站长在后台上传、预览、启用，随时可停用回官方界面。

本项目使用 **DStatus Theme SDK v1**，契约为 `1.0`，运行时版本见 `DStatusTheme.version`。主题最低支持 DStatus 2.26.12.011 正式版。

**你只需要写界面和样式。** 数据、实时更新、权限、单位换算、文字格式化、路由、亮暗、本机偏好、各种状态都由 `window.DStatusTheme` 提供；发现自己在拼接口、换算单位、手算到期天数，多半是 SDK 里有现成的，先查 `docs/SDK.md` 和 `src/dstatus-theme.d.ts`。

## 命令

```bash
npm install
npm run dev            # 本地开发台，默认 http://localhost:5173
npm run types          # 从 CLI 同步 SDK 类型，指定主控可追加 -- --target <地址>
npm run build          # 类型检查并构建 dist/
npm run check          # 静态检查
npm run check:browser  # 用 Chromium 检查已构建的 dist/
npm run pack    # 构建并打包成 out/<id>-<version>.zip
```

- **版本号**：每次交付新版安装包时递增主题版本号。常规修复递增补丁版本，同步更新 `manifest.json`、`package.json` 和 `package-lock.json` 的项目版本。
- **数据来源**。默认探测本机 5555 端口的主控，未连通则启用离线沙箱。可通过 `DSTATUS_TARGET=http://主控地址:端口 npm run dev` 指定主控。
- **边缘状态**。在「DS 开发」面板切到沙箱，通过 `?__sandbox_fault=<场景>` 测试 `empty`、`disconnect`、`error`、`denied`。
- **装到站点**。上传 `out/` 中的 ZIP。新主题可先预览再启用。替换已启用的同 ID 主题会立即影响访客。地址加 `?ds_theme=off` 可看官方前端。

## 必须遵守（主控出页和安装时依赖这些）

1. `index.html` 的 `<head>` 里保留 `<!--ds:inject-->`，并保留 `</body>`。
2. 构建用相对地址（`vite.config.ts` 已设 `base: "./"`）；站内页面链接用 `DStatusTheme.router.href(...)` 生成，包内资源用相对路径。
3. 构建产物里不要自己引 SDK。清单声明 `theme.sdk: 1`，由主控出页时注入。
4. 数据只经 `window.DStatusTheme` 取，不自己请求主控接口。
5. 接管哪些页面写在 `manifest.json` 的 `theme.pages`（`home`、`node`、`network-quality`、`service-status`），运行时以 `DStatusTheme.config.pages` 为准，只给这些页面注册渲染器；跳到其他站内地址用整页跳转。
6. 入口先 `await DStatusTheme.init()`，画完首屏调用一次 `DStatusTheme.ready()`。10 秒内没调用，主控会把访客退回官方页面。
7. `config.branding.showDStatusLink` 为 true 时，页脚显示指向 `config.branding.href` 的 DStatus 链接（站长套餐决定）。
8. 站长的功能设置照着画：导航（`config.navigation`）、节点详情页签（`config.nodePage.tabs` 的 `visible`）、页脚（`config.footer`）、首页区块与字段开关（`config.home`）、服务状态页面模式（`router.route` 的 `layout`：`standalone` 时不画站点导航、登录入口和站点页脚）。外观（壁纸、毛玻璃、配色）归你的设计。配置的完整说明在 `docs/官方功能清单.md`。开发页面的控制台出现 `[DStatus 主题自检]` 警告时，交付前改到没有。
9. 包的限制：zip ≤ 50 MB，单文件 ≤ 8 MiB，文件数 ≤ 5000，不能有 `.` 开头的隐藏文件。

## 建议

- 实时数据每秒都在变：数字和晚到的内容别把旁边的元素推来推去（SDK 的 `format` 结果带 `placeholder`，可以拿来定宽）。
- 深空星海固定使用深色外观，保留访客的跨主题明暗偏好。手机到大屏都要能用。
- 每种状态（加载、空、出错、断线、无权）都给个样子，用上面的 沙箱 逐个看。
- 要有自己的样子，不照搬官方前端的布局和配色。

## 先读什么

1. `src/main.tsx` 与 `src/App.tsx` 负责启动、路由和全局设置。
2. `docs/SDK.md`：SDK 怎么用；`src/dstatus-theme.d.ts`：精确类型与中文注释。
3. `docs/配方.md`：常见任务的写法；`docs/官方功能清单.md`：官方给游客的功能与对应的 SDK 方法（做不做由你），以及站长设置。
4. `src/sdk.ts` 提供 React 的 `useStore` / `useResource`。

文档没写清、SDK 缺能力的地方，按最合理的方式先做，再记进 `FEEDBACK.md`。
