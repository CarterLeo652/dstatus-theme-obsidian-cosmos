# DStatus 前台主题开发目录（给开发主题的 agent 读）

你在做一个 **DStatus 前台主题**：一整套自己设计的访客前端，替换 DStatus 默认的访客首页、节点详情页（可选再加网络质量页）。布局、组件、样式、交互全部由你决定，用不用前端框架都行。产物是一个 zip，站长在后台上传、预览、启用，随时可停用回官方界面。

现在是 **预览版（SDK 0.4 预览，准确版本看 `DStatusTheme.version`）**：方法与数据结构以后可能调整。

**你只需要写界面和样式。** 数据、实时更新、权限、单位换算、文字格式化、路由、亮暗、本机偏好、各种状态都由 `window.DStatusTheme` 提供；发现自己在拼接口、换算单位、手算到期天数，多半是 SDK 里有现成的，先查 `docs/SDK.md` 和 `src/dstatus-theme.d.ts`。

## 命令

```bash
npm install
npm run dev     # http://localhost:5173 ，数据来自 DSTATUS_TARGET 指向的主控；地址加 ?ds_mock=<场景> 看边缘状态
npm run types   # 主控升级后跑一次：从主控拉最新的 SDK 类型到 src/dstatus-theme.d.ts
npm run pack    # 构建并打包成 out/<id>-<version>.zip
```

- **版本号**：每次交付新版安装包时递增主题版本号。常规修复递增补丁版本，同步更新 `manifest.json`、`package.json` 和 `package-lock.json` 的项目版本。
- **数据来源**：`DSTATUS_TARGET` 默认 `http://localhost:5555`，换别的：`DSTATUS_TARGET=http://主控地址:端口 npm run dev`。主控必须是带主题 SDK 的版本，开发时按游客看到的取，不需要登录（站长登录后同一份数据会更完整，结构不变）。开发服务器把 `/api`、`/ws`、`/_theme-sdk`、`/_ds` 转给主控，并像主控那样出页（注入 SDK、主题身份和首屏数据），所以页面里直接写站内地址。
- **边缘状态**：开发页面地址加 `?ds_mock=<场景>`：`offline` 全部离线、`empty` 没有节点、`error` 读取失败、`disconnect` 连接中断、`nodes`（加 `&ds_mock_nodes=N` 放大节点数）、`network-off` 无网络探测、`warning` 高占用告警、`expiring` 快到期、`unlimited` 不限量、`denied` 访客无权。
- **装到站点**：后台「插件」页 › 上传自制主题，选 `out/` 里的 zip；点「预览」只有自己看到，确认后再「启用」。看官方前端：地址加 `?ds_theme=off`。

## 必须遵守（主控出页和安装时依赖这些）

1. `index.html` 的 `<head>` 里保留 `<!--ds:inject-->`，并保留 `</body>`。
2. 构建用相对地址（`vite.config.ts` 已设 `base: "./"`）；站内页面链接用 `DStatusTheme.router.href(...)` 生成，包内资源用相对路径。
3. 构建产物里不要自己引 SDK：主控出页时注入 `/_theme-sdk/v0.js`。
4. 数据只经 `window.DStatusTheme` 取，不自己请求主控接口。
5. 接管哪些页面写在 `manifest.json` 的 `theme.pages`（`home`、`node`、`network-quality`、`service-status`），运行时以 `DStatusTheme.config.pages` 为准，只给这些页面注册渲染器；跳到其他站内地址用整页跳转。
6. 入口先 `await DStatusTheme.init()`，画完首屏调用一次 `DStatusTheme.ready()`。10 秒内没调用，主控会把访客退回官方页面。
7. `config.branding.showDStatusLink` 为 true 时，页脚显示指向 `config.branding.href` 的 DStatus 链接（站长套餐决定）。
8. 站长的功能设置照着画：导航（`config.navigation`）、节点详情页签（`config.nodePage.tabs` 的 `visible`）、页脚（`config.footer`）、首页区块与字段开关（`config.home`）、服务状态页面模式（`router.route` 的 `layout`：`standalone` 时不画站点导航、登录入口和站点页脚）。外观（壁纸、毛玻璃、配色）归你的设计。三档的完整说明在 `docs/官方功能清单.md`。开发页面的控制台出现 `[DStatus 主题自检]` 警告时，交付前改到没有。
9. 包的限制：zip ≤ 50 MB，单文件 ≤ 8 MiB，文件数 ≤ 5000，不能有 `.` 开头的隐藏文件。

## 建议

- 实时数据每秒都在变：数字和晚到的内容别把旁边的元素推来推去（SDK 的 `format` 结果带 `placeholder`，可以拿来定宽）。
- 亮色、暗色都要能看；手机到大屏都要能用。
- 每种状态（加载、空、出错、断线、无权）都给个样子，用上面的 `?ds_mock` 逐个看。
- 要有自己的样子，不照搬官方前端的布局和配色。

## 先读什么

1. `src/main.ts`：空白主题，三页加全部状态的标准用法示范，外观刻意朴素，换成你的设计。
2. `docs/SDK.md`：SDK 怎么用；`src/dstatus-theme.d.ts`：精确类型与中文注释。
3. `docs/配方.md`：常见任务的写法；`docs/官方功能清单.md`：官方给游客的功能与对应的 SDK 方法（做不做由你），以及站长设置的三档。
4. 用 React / Vue：`adapters/` 里有 `useStore` / `useResource`，复制进 `src/` 用。

文档没写清、SDK 缺能力的地方，按最合理的方式先做，再记进 `FEEDBACK.md`。
