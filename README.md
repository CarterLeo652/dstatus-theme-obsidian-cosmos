<p align="center">
  <img src="docs/readme/cover.webp" alt="深空星海 · Obsidian Cosmos" width="100%">
</p>

<h1 align="center">🌌 Obsidian Cosmos · 深空星海</h1>

<p align="center">
  <strong>为 DStatus 打造的黑金深空天文台风服务器监控主题</strong><br>
  在三维星图上俯瞰全球节点，实时追踪集群算力、三网波动与服务可用性 ✨
</p>

<p align="center">
  <a href="https://github.com/CarterLeo652/dstatus-theme-obsidian-aura/releases"><img src="https://img.shields.io/badge/Version-v1.2.3-f0b35a?style=flat-square&logo=github&logoColor=0a0a0b" alt="Version"></a>
  <img src="https://img.shields.io/badge/DStatus-%E2%89%A5%202.26.12.011-1a1a1d?style=flat-square&labelColor=0a0a0b&color=7ec9a9" alt="DStatus >= 2.26.12.011">
  <img src="https://img.shields.io/badge/Stack-React%2019%20%C2%B7%20TypeScript%20%C2%B7%20WebGL-1a1a1d?style=flat-square&labelColor=0a0a0b&color=7daef2" alt="Tech Stack">
  <a href="https://mjj.co.fo/"><img src="https://img.shields.io/badge/Live%20Demo-mjj.co.fo-f0b35a?style=flat-square" alt="Live Demo"></a>
</p>

<p align="center">
  <a href="https://mjj.co.fo/"><img src="docs/readme/demo.svg" width="94" alt="在线演示"></a>
  &nbsp;
  <a href="#-安装主题"><img src="docs/readme/install.svg" width="94" alt="安装主题"></a>
  &nbsp;
  <a href="#-移动端适配"><img src="docs/readme/mobile.svg" width="94" alt="手机预览"></a>
</p>

---

## ✨ 视觉与交互亮点

| 维度 | 核心体验 |
| :--- | :--- |
| 🌌 **WebGL 3D 深空星网** | 原生 WebGL 渲染数万颗星尘、三维星云纤维与随机流星，自适应 60fps / 30fps 帧率并响应鼠标微视差 |
| 🪐 **交互式 3D 星图地球** | 预编译全球轮廓与大圆飞线光轨，支持拖拽旋转、悬停定位与一键按地区筛选节点 |
| 🎞️ **全链路流畅动效** | GPU 加速 `SmoothBar` 流体进度条、FLIP 卡片重排、滑块过渡与图表曲线平滑插值变形 |
| 📡 **综合 / 三网双形态卡脚** | 首页卡片锁定 `40px` 等高切换：综合模式展示全宽 `24h 趋势` 光学曲线，三网模式展示 `3px × 24` 段三网状态光带 |
| 📈 **高精度示波器曲线** | 黑曜石隔离圈精准光点、触摸拖拽与方向键无障碍读数、最多 6 条探测线路同轴对比 |
| 🛡️ **完整适配站长配置** | 遵循 DStatus 主题 SDK 规范，兼容导航、节点页签、首页字段开关、服务状态独立单页与各类异常状态 |

---

## 🪐 首页总览与星图指挥台

顶部集成在线节点计数、集群健康关注弹窗、可拖拽 **3D 星图地球** 与实时总吞吐量示波器波形；下方每张服务器卡片内置 CPU / 内存 / 磁盘流体遥测条、周期流量进度条，以及三列顶底齐平的 **综合延迟 · 丢包 · 全宽 `24h 趋势`** 光学微波形。

[![首页总览：三维星图地球、集群吞吐量波形与服务器卡片](docs/screenshots/home.webp)](docs/screenshots/home.webp)

### 📡 一键切换「综合 / 三网」光带模式

点击工具栏的 **「综合 / 三网」** 切换按钮，配置了国内三网探测的节点会自动展开 **电信 · 联通 · 移动** 三通道读数与 `3px × 24` 段光学健康状态带，未配置三网的海外节点则优雅回退至综合曲线，高度严格锁定零跳动。

[![首页卡片三网模式：电信/联通/移动 24 小时光学状态带](docs/screenshots/home-isp.webp)](docs/screenshots/home-isp.webp)

---

## 📊 节点详情与多线路对照

### ⚡ 实时硬件遥测与资源曲线

展示节点硬件配置、实时网速、TCP/UDP 连接数、磁盘 I/O、多核 CPU 矩阵、流量账本柱状图、IP 情报风控与流媒体 / AI 解锁检测；带宽与 CPU / 内存 / SWAP 历史曲线支持 `10分` 至 `60天` 无刷新平滑过渡。

[![节点详情页：系统信息与实时带宽/资源历史曲线](docs/screenshots/node-detail.webp)](docs/screenshots/node-detail.webp)

### 🎯 三网及多目标延迟 / 丢包对比

在 **「三网及目标延迟」** 面板中，默认叠绘全部目标曲线；点击任意探测目标 Chip 即可加入多线路对比（最多同时选择 **6 条**），并支持在 **延迟** 与 **丢包** 视图间丝滑切换，直观锁定丢包尖峰。

[![节点详情三网及目标延迟对比：多线路同轴悬停读数](docs/screenshots/node-latency.webp)](docs/screenshots/node-latency.webp)

---

## 🌐 网络质量矩阵 & 🩺 服务状态

<details open>
<summary><strong>🌐 网络质量延迟矩阵</strong> — 24 段全网走势、运营商展开与晚高峰视角</summary>
<br>

- 顶部呈现全网 24 段健康走势条，支持鼠标悬停、触摸滑动与键盘方向键逐段查看基线与异常统计。
- 支持 **按运营商合并** / **按全部探测点展开**，点击任意节点行即可展开该节点的多线路历史曲线。
- 支持开启 **🌙 晚高峰**（北京时间 20:00–24:00）与勾选 **2~6 台节点** 进行共同线路横向对比。

[![网络质量延迟矩阵与展开的多线路历史曲线](docs/screenshots/network-quality.webp)](docs/screenshots/network-quality.webp)

</details>

<details open>
<summary><strong>🩺 服务状态监控</strong> — 可用率时间轴、响应耗时与故障回溯</summary>
<br>

- 总览页展示公开服务的 90 天可用率健康条与当前故障横幅；点击卡片进入详情页可切换 `24h / 7d / 90d` 查看响应延迟曲线与近期故障事件记录。
- 完整支持站长配置的 **独立单页模式（`standalone`）**，自动隐藏主站导航与登录入口。

[![服务状态详情页：可用性时间轴与响应延迟曲线](docs/screenshots/service-status.webp)](docs/screenshots/service-status.webp)

</details>

---

## 📱 移动端适配

针对小屏与触屏设备专项调优：禁用移动端冗余位移动效与 Safari 闪回，所有图表与健康条均支持手指滑动查数。点击图片可查看原尺寸。

<p align="center">
  <a href="docs/screenshots/mobile-home.webp"><img src="docs/screenshots/mobile-home.webp" width="38%" alt="移动端首页：星图地球与节点总览"></a>
  &nbsp;&nbsp;&nbsp;
  <a href="docs/screenshots/mobile-node.webp"><img src="docs/screenshots/mobile-node.webp" width="38%" alt="移动端节点详情：实时带宽与资源曲线"></a>
</p>

---

## 🚀 安装主题

> 适用于 **DStatus 2.26.12.011 正式版及以上**，本地构建需要 Node.js 20 或以上版本。
> 如果已从 [GitHub Releases](https://github.com/CarterLeo652/dstatus-theme-obsidian-aura/releases) 下载好 ZIP 安装包，可直接跳到第 2 步。

1. **构建主题 ZIP 包**（在仓库根目录执行，产物生成于 `out/obsidian-aura-<版本号>.zip`）：

   ```bash
   npm ci
   npm run pack
   ```

2. **上传安装包**。进入后台「插件 → 已安装 → 主题」，选择「上传自制主题」。**如果已启用同 ID 的主题，上传替换会立即影响访客。** 升级前请保留旧版 ZIP。需要私下试用时，先换用独立主题 ID 打包。
3. **配置外观**。首次安装可先预览再启用。主题设置支持强调色、星空密度和亮度、地球旋转、地区悬停定位、动效、低功耗模式、统计栏和紧凑卡片等选项。主题固定使用深色外观，默认采用黑金配色。系统或访客的明暗偏好不会改变主题底色。

💡 *提示：随时可在站点地址后追加 `/?ds_theme=off` 临时切换回官方前端做对照。*

---

## 🛠️ 本地开发与调试

```bash
npm ci
npm run dev
# 指定主控联调时使用
DSTATUS_TARGET=https://你的主控地址 npm run dev

# 从 CLI 内置 SDK 同步类型，或指定目标主控
npm run types
npm run types -- --target https://你的主控地址

npm run build
npm run check
npm run check:browser
npm run pack
```

开发服务器默认访问 `http://localhost:5173`。它会探测本机 5555 端口的主控，未连通时使用离线沙箱。也可在「DS 开发」面板切换数据源。沙箱包含 11 台示例节点，覆盖离线、过期、多盘、双栈等场景。通过 `?__sandbox_fault=empty` 测试空站点，将参数值换成 `disconnect`、`error`、`denied` 可测试断连、读取失败和无权限。

浏览器检查使用当前 `dist/`，需先构建。若未自动检测到 Chromium，可通过 `DSTATUS_CHROME_PATH` 指定浏览器路径。

---

## 📚 相关文档

- 📖 [主题 SDK 说明](docs/SDK.md)
- 🧪 [常见开发配方](docs/配方.md)
- ⚙️ [站长配置与访客功能清单](docs/官方功能清单.md)
