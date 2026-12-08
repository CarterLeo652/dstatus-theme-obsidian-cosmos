# DStatusTheme SDK 0.4 使用指南（预览版 0.4.0-preview.12）

这份是**怎么用**；每个方法、字段的精确类型与单位以 `src/dstatus-theme.d.ts` 为准（编辑器里悬停就有中文说明），这里不重复。常见任务的最短写法看 `docs/配方.md`，官方有哪些游客功能看 `docs/官方功能清单.md`。

运行时由主控注入，主题里直接用 `window.DStatusTheme`。数据**按当前访问者身份**给：游客看到游客能看的那一份（站长设成对游客隐藏的节点、字段不会出现），站长登录后看到更完整的同一份数据（多出隐藏节点、对游客关闭的字段）；登录由官方页面处理，主题不用对接，`config.viewer.signedIn` 只告诉你是否已登录（可用来显示「进入后台」入口）。没有权限的资源会明说 `denied`，不会给空数据冒充。两种身份数据结构相同，主题按 `denied` 处理即可。终端、管理等后台功能不经 SDK。

## 一、入口与生命周期

```ts
const ds = window.DStatusTheme;
await ds.init();            // 第一行：兑现后所有同步读取（config、format…）才可用
// …同步读首帧数据、画界面…
ds.ready();                 // 首屏画完调用一次（多次调用只记第一次）
```

- **`init()` 之前只有 `version / contract / capabilities`、`init`、`colorMode`、`storage`、`dom`、`sparkline`、`ready / readyAt` 可用**；读 `ds.format`、`ds.config` 等其余成员会抛 `Error("请先 await DStatusTheme.init()")`（有消息、有堆栈），别在模块顶层读；用 `let fm; await ds.init(); fm = ds.format;`。拒绝的 Promise 也是 `Error`（带 `code`、`message`）。
- 主控出页时已内联启动配置与首屏数据，`init()` 立即兑现；`subscribe` 的第一次回调是同步的，所以第一帧就是有数据的，不用等网络。
- 页面接管：`ds.config.pages` 是站点最终允许主题接管的页面（`home` 首页、`node` 节点详情、`network-quality` 网络质量、`service-status` 服务状态与单服务详情），来自 `manifest.json` 的 `theme.pages`。**只给 `config.pages` 里有的页面注册渲染器**，其余地址（未声明的页面、`/admin`、登录…）整页跳转，那里是官方页面。
- **开发时**主控不出页，`vite.config.ts` 会模仿它注入 `<script id="ds-theme">`（含 manifest 声明的 `pages`）、开发模拟标记 `<meta name="dstatus-theme-dev">` 与 SDK，并把主控内联在同一页面里的 `ds-bootstrap`、`ds-snapshot`、`ds-page-data` 原样带上（首帧与正式出页一致；连不上主控时终端提示并退回没有首屏数据）；没有 `ds-theme` 时 `config.pages` 是空的，SDK 会在控制台警告一次，页面什么都不会画。
- **开发模拟**：有开发模拟标记时，地址加 `?ds_mock=<场景>` 就得到各种边缘状态（见下面「开发模拟」）；正式出页没有这个标记，`?ds_mock` 不起作用。
- 版本：`ds.version` 是 SDK 实际版本，`ds.capabilities` 是已装配的能力；预览期个别能力还没装配（见下），用之前看这两个，不要只信类型。

## 二、Store 与 Resource

**Store**：`get()` 取当前值，`subscribe(fn)` 订阅，返回取消函数。
- **第一次回调在 `subscribe` 返回前同步发生**，之后只在值变化时通知；值没变时 `get()` 返回同一个引用。
- 取消函数是幂等的；回调第二个参数也是取消函数，可在回调里自取消。
- 最后一个订阅取消，底层请求 / 连接 / 计时器就释放；页面隐藏时 SDK 自己暂停（节点实时连接隐藏 30 秒后才断开），回来按同一资源重取。**切页面时一定要取消订阅。**

**Resource**（大多数数据都是）：Store 的值是 `{ data, phase, freshness, availability, error, receivedAt }`，`ResourceStore` 另有 `refresh()`：

| 字段 | 含义 | 界面上怎么处理 |
|---|---|---|
| `data` | 最近一次成功的结果；没有、换了对象、被撤权后是 `null` | 有就画，不要用空数组、0 冒充 |
| `phase` | `loading` 读取中 / `ready` 本轮结束（不代表成功） | `data` 为空且 `loading` → 加载中 |
| `freshness` | `live` 最近成功 / `stale` 断线、过期、失败 | `stale` 且有 `data` → 保留旧数据，提示「不是最新」 |
| `availability` | `ok` / `disabled`（站长关了）/ `denied`（访客无权）/ `locked`（套餐）/ `unsupported`（宿主还没做） | 非 `ok` 时没有数据，用 `format.availability()` 写原因 |
| `error` | 读取失败的公开错误 | `format.error()` 出文字，给「重试」按钮调 `refresh()` |

状态的完整写法（加载、空、错误、断线保留旧数据、无权、不支持）在 `src/ui.ts` 的 `watch()`，约 30 行，配方 8 是它的最短版。

## 三、有哪些仓（一行一个）

| 入口 | 是什么 | 类型 |
|---|---|---|
| `config` / `configuration` | 站点配置（站名、导航、页脚、品牌链接、外观、首页字段开关、`pages`）；后台改了会推送。导航、页脚、首页开关这类功能设置要照办，外观归主题，见 `docs/官方功能清单.md`「站长的设置分三档」 | `ThemeConfig` |
| `nodes` | 全站节点：`bySid`、`list`，每次推送带 `added / removed / changed`（sid）；`sortOptions` 是可用排序项 | `NodesStore` |
| `homeQuery` | 首页筛选与排序状态：`set(patch)` / `reset()`；`results` 是算好的结果（列表、各状态 / 健康 / 到期档的数量、分组） | `HomeQueryApi` |
| `overview` | 全站汇总：节点数、在线、健康分布、总速度、资源均值、到期分布 | `OverviewValue` |
| `network` | 全站各节点当前延迟与丢包，按 sid（约一分钟一次）；综合值之外，`isps` 是电信、联通、移动三格（主控算好，不要自己识别运营商或求平均），每格带最近 24 小时 `trend24h`，用法见配方 16 | `Record<sid, NetworkView>` |
| `node(sid)` | 单节点：`view`（首页那份）、`detail`、`network`、`traffic`（`setView` 切月度/当期，含 `todayUsed`）、`history(range, kind)`、`trafficHistory`、`diskHistory`、`ipInfo`（位置与风险）、`streamingUnlock`（平台解锁；`query()` 按分类、状态筛选）、`networkQuality` | `NodeHandle` |
| `networkQuality` | 网络质量页：`ranges`（站长开放的时间范围）、`board(range)`（节点×线路）、`series`、`compare`、`target`… | `NetworkQualityApi` |
| `serviceStatus` | 服务状态：`overview`（总体状态、各服务、当前与近期事件）、`service(key).history(range)`；声明 `service-status` 可接管服务状态页，不声明也可把数据放进你自己的页面 | `ServiceStatusApi` |
| `appearance` | 访客最终生效的外观（站长默认 + 访客本机选择）：亮暗、品牌色、壁纸（含加载状态）、毛玻璃、自定义 CSS；`setPreferences()` 改本机选择 | `AppearanceApi` |
| `features` | 各游客功能当前是否可用；关了的功能对应的仓会停源清空 | `Record<FeatureKey, FeatureValue>` |
| `connection` | 真实传输状态：`idle`（本页没有实时订阅，如网络质量页）/ `connecting`（首次连接）/ `live` / `fallback-http` / `reconnecting` / `offline`；`paused` 是页面隐藏的暂停。**只有 `reconnecting`、`offline` 是「断了」** | `ConnectionValue` |
| `preferences` | 访客的显示偏好（首页卡片/列表、排序记忆、网络看综合还是三网 `homeNetwork`…），与官方前端共用、记在本机 | `PreferencesApi` |
| `storage` | 主题私有的本机存储，按主题 id 隔离，`get(key, fallback)` / `set` / `subscribe` | `StorageApi` |
| `colorMode` | 亮暗：`get()`、`set('light'｜'dark'｜'system')` | `ColorModeApi` |
| `router` | 路由：`start(handlers)`、`href(page, params)`、`navigate(href)`、`route`（当前路由仓） | `Router` |
| `assetPreview` | 游客资产汇总（价格、剩余价值）；多数站点对游客是 `denied` | `AssetPreviewValue` |
| `load(name)` | 按需加载的大模块（目前有 `"map"`：世界轮廓、经纬度转像素、国家锚点；`"icons"`）；同一个只加载一次 | `LazyModules` |

## 四、单位与约定

- 字节 `B`；速度 `B/s`（要显示 bits 还是 bytes 由站点设置，**交给 `format.speed()`**，主题不要自己换算）；时间戳是**秒**（`readyAt`、历史图表的 `t` 是毫秒）；延迟 `ms`；各种 `usage` / 百分比是 0–100；`null` 永远是「没有数据」，不要显示成 0。
- 不限量的流量：`unlimited: true`，`usage` 为 `null`，**只显示已用量，不画进度条**。
- 离线或刚接入的节点，很多指标是 `null`，一律显示「--」（`format` 已经处理）。
- 站内页面链接用 `ds.router.href('node', { sid })` 生成（`/stats/<sid>`），不要手拼。

## 五、format：文字一律交给它

`ds.format.bytes / speed / percent / latency / loss / duration / relative / dateTime / uptime / expiry / money / os / region / protocol / state / availability / error / sort / …`，每个都返回 `Formatted`：

| 字段 | 用途 |
|---|---|
| `text` | 整段文字 |
| `num` / `unit` | 数字与单位拆开，分别放进数字格与单位格（数字右对齐、单位另占一格，值变化时位置不动） |
| `placeholder` | 该格式在合理范围内的最长输出 `{ num, unit, text }`（如百分比 `100.0` + `%`，字节 `1.00` + `TB`），用来给数字格、单位格预留宽度 |
| `fullText` | 被省略时的完整文字，放 `title` |

占位就是真实的最长输出，**直接用**：把 `placeholder.num / unit` 写进格子的 `data-ph`，样式里用不可见的伪元素按同一字体排出它撑住最小宽度，值怎么变格子都不动（`src/ui.ts` 的 `put()`、`src/style.css` 的 `.v`）。注意右对齐的数字文字起点也会被算作布局偏移（`--` → `96.0`、`9.9` → `10.0`），写法见配方「数字格」一节。边界：字节 / 速度进位到下一档（`1023 KB` 显示 `1.00 MB`，不会出 `1.02e+3`）；`null` 输出「--」之类的缺数文字，也有占位。节点历史范围的名称用 `format.historyRange(range)`。

## 六、素材、路由、存储与偏好

- 素材（国旗、系统图标、壁纸预设）地址都由 SDK 给：节点上的 `region.flagUrl`、`os.iconUrl`，`ds.assets.flag(code)`、`ds.assets.wallpaperPresets()`。不要自己拼 `/img/...`。图片先写死宽高再加载。
- `router.start({ home, node, 'network-quality', 'service-status', notFound })`：SDK 接管站内链接点击、前进后退、滚动恢复、标题；渲染器收到 `{ params }`（节点页有 `params.sid`，服务详情有 `params.key`，服务总览没有 key），返回清理函数，切页时被调用。服务链接用 `router.href('service-status', { key })`。
- 页面外框：`router.route` 的值带 `layout`。站长把服务状态设成「独立单页」时，服务状态总览与单服务详情是 `standalone`，`<html>` 同时带 `data-ds-layout="standalone"`：不画站点导航、登录入口和站点页脚，页头写「`config.serviceStatus.siteName` 服务状态」并链回 `router.href('service-status')`，DStatus 链接照旧按 `branding`。其余页面都是 `site`。站长改了设置会随配置推送变过来，主题只要跟着 `route` 或这个属性画，不用自己判断是哪一页、哪种模式。
- 换页动画（可选）：`router.start(handlers, { viewTransition: true })` 让换页走浏览器的视图过渡。SDK 等浏览器给旧页截好图，才清理旧页、调渲染器、回顶或恢复滚动，所以长页面后退不会先跳到顶部再淡入；过渡期间 `<html data-ds-nav="forward|back">`（后退为 `back`）。主题只写样式：`::view-transition-old(root)` / `::view-transition-new(root)` 管整页淡出淡入，`view-transition-name` 让同一个东西在两页之间滑过去（同一时刻一个名字只能给一个元素，重名时浏览器会放弃整次过渡、照常换页）；入场动画写在 `html[data-ds-nav] …` 下，这个标记在旧页截图之后才出现，不会动到旧页。首屏、只换锚点、浏览器不支持（同页视图过渡 Chrome / Edge 111、Safari 18、Firefox 144 起支持）、系统开了「减少动态效果」、站长在个性化里关了「页面切换动画」时照常直接切换（主题自己另写的切页动画也看 `appearance.get().pageTransitions`）；主题自己的动画也写在 `@media (prefers-reduced-motion: no-preference)` 里。旧页和新页的淡出淡入曲线不一样时，给 `::view-transition-old(root)`、`::view-transition-new(root)` 写 `mix-blend-mode: normal`，否则两页相同的地方（顶栏、底色）会在中途变亮。
- 后台偏好自检：开发服务器（`npm run dev`）和管理员私人预览里，`ready()` 之后、每次换页后，SDK 对照站长的设置检查页面，没按设置画的在控制台报 `[DStatus 主题自检] …`（导航少了站长配置的入口、导航里出现站长没打开的页面、独立单页还显示着站点导航、页脚少了站长写的文字或链接、缺 DStatus 链接）。交付前改到没有警告。访客页面不下载也不运行。
- 偏好分两类：`preferences.*` 是和官方共用的访客偏好（首页卡片/列表这类），`storage` 是主题自己的（记主题自己的开关）。亮暗用 `colorMode`，不用自己存。

## 七、开发模拟：边缘状态不用等真的出事

开发服务器（`npm run dev`）注入了开发模拟标记，地址加 `?ds_mock=<场景>` 即可看到：

| 场景 | 看到什么 |
|---|---|
| `offline` | 全部节点离线（实测：卡片是离线样式、概况在线 0） |
| `empty` | 没有任何节点（空列表） |
| `error` | 各数据读取失败（要有「重试」） |
| `disconnect` | 连接中断：保留旧数据，`connection` 变 `reconnecting`/`offline` |
| `nodes` | 放大节点数，`&ds_mock_nodes=N`（压布局与性能） |
| `network-off` | 没有网络探测数据（延迟、丢包显示缺数「--」） |
| `warning` | 资源占用很高、健康度警告 / 严重（实测：CPU 88%、内存 86%） |
| `expiring` | 到期临近、今日到期 |
| `unlimited` | 流量不限量（没有进度条）；Demo 默认就是不限量，看不出差别 |
| `denied` | 访客无权（各仓 `availability` 为 `denied`） |

`ds.capabilities` 含 `mock` 表示当前 SDK 支持开发模拟。正式出页没有这个标记，`?ds_mock` 对访客无效。

## 八、预览期已知情况

0.4 还在预览（当前 `0.4.0-preview.12`，契约 `"0.4"`）：`route-monitor`（`experimental`）仍是 `unsupported`；Demo 主控的壁纸、毛玻璃、自定义 CSS 没开（`features` 为 `disabled`），主题要写好「站长没开就不画」；`streamingUnlock` 在 Demo 里没有检测报告（`report` 为 `null`），主题要写「还没有检测报告」。主题里按「非 `ok` 就说明原因」写，别的变化不用改。`nodes` 每个订阅者的第一次回调里 `added`、`changed` 是全部 sid，之后才是相对上一帧的增减。其余问题与规避办法记在 `FEEDBACK.md`。

## 九、各页首帧就绪表：`init()` 之后哪些数据已经同步可读

「首帧」就是 `await ds.init()` 之后，主题第一次同步 `subscribe` 到的值。**主控内联了的（`ready`）第一帧就能画满；没内联的（`loading`）要等一次请求，数据一定晚于首帧到——这样的区块必须先画同尺寸的骨架，晚到的数据只改文字，不改尺寸、不切换 `hidden`**（配方 16、质量标准第一节）。


- `ready` = 首帧就有 `data`；`loading` = 没有 `data`，`phase` 为 `loading`，要等请求。`ready*` 表示有 `data` 但 `phase` 还是 `loading`（内联的是旧一份，正在后台刷新，刷新完只改数值）。

**首页 `/`**

| 数据 | 首帧 |
|---|---|
| `config`、`configuration`、`appearance`、`connection`、`features` | ready |
| `nodes`、`overview`、`homeQuery.results` | ready |
| `network`（各节点延迟、丢包） | ready*（有数据，后台刷新；约一分钟一次） |

**节点详情 `/stats/<sid>`**

| 数据 | 首帧 |
|---|---|
| `config`、`configuration`、`appearance`、`connection`、`features` | ready |
| `node(sid).view`、`node(sid).detail` | ready |
| `nodes`（全站节点） | **loading**（详情页没有内联全站节点） |
| `node(sid).traffic`、`.network`、`.ipInfo`、`.streamingUnlock`（含 `.query()`）、`.trafficHistory(…)`、`.diskHistory(…)`、`.history(…)` | **loading**（各自一次请求） |

**网络质量 `/network-quality`**

| 数据 | 首帧 |
|---|---|
| `config`、`configuration`、`appearance`、`connection`、`features` | ready |
| `networkQuality.ranges`、`.board(24h)`、`.compare([…], 24h)`、`.target(…, 24h)` | ready（实测的是 24h；别的时间范围没测，按 loading 对待） |
| `networkQuality.series(sid, 24h)` | **loading** |

**服务状态 `/service-status`、服务详情 `/service-status/services/<key>`**

| 数据 | 首帧 |
|---|---|
| `config`、`configuration`、`appearance`、`connection`、`features` | ready |
| `serviceStatus.overview`（总览页） | ready |
| `serviceStatus.service(key).history(range)`（详情页地址里的范围，缺省 `7d`） | ready；换别的范围 **loading** |

看到的几个后果：节点详情页除 `detail` 外全是晚到的，流量、线路延迟、IP、流媒体、历史曲线都要先画好固定尺寸的位置；`traffic` 决定「月度 / 当期」按钮可不可用，首帧用 `disabled`，别用 `hidden`。
