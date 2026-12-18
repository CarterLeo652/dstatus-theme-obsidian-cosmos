[![深空星海 · Obsidian Cosmos · DStatus 主题](docs/readme/event-horizon.webp)](https://mjj.co.fo/)

<p align="center">
  <strong>深空星海 · DStatus 纯深色主题</strong><br>
  节点分布、线路质量与服务可用性
</p>

<p align="center">
  <img src="docs/readme/compatibility.svg" width="450" alt="主题 v1.0.0，要求 DStatus 2.26.12.011 或更高版本，使用 Theme SDK v1">
</p>

<p align="center">
  <a href="https://mjj.co.fo/"><strong>🪐 演示</strong></a> · <a href="#-快速安装"><strong>🚀 安装</strong></a> · <a href="#-手机预览"><strong>📱 手机</strong></a> · <a href="#-外观与动效"><strong>🎨 设置</strong></a>
</p>

[![首页全景，地球显示节点分布，下方为实时吞吐量与三网卡片](docs/screenshots/home.webp)](docs/screenshots/home.webp)

<p align="center"><sub>沙箱示例数据 · 点击截图查看原图</sub></p>

## 🔭 面板导览

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>🖥️ 节点概况</strong><br>
      <sub>资源曲线和流量</sub><br><br>
      <a href="docs/screenshots/node-detail.webp"><img src="docs/screenshots/node-detail.webp" alt="节点硬件、实时流量和资源历史曲线"></a>
    </td>
    <td width="50%" valign="top">
      <strong>🛡️ IP 信息</strong><br>
      <sub>风险与平台检测</sub><br><br>
      <a href="docs/screenshots/node-ip.webp"><img src="docs/screenshots/node-ip.webp" alt="IP 归属地、风险评分和各平台检测结果"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>📡 网络质量</strong><br>
      <sub>延迟矩阵与探测</sub><br><br>
      <a href="docs/screenshots/network-quality.webp"><img src="docs/screenshots/network-quality.webp" alt="延迟矩阵中展开节点后的探测历史"></a>
    </td>
    <td width="50%" valign="top">
      <strong>🟢 服务状态</strong><br>
      <sub>可用率与故障记录</sub><br><br>
      <a href="docs/screenshots/service-status.webp"><img src="docs/screenshots/service-status.webp" alt="服务近 7 天的可用性时间轴和响应曲线"></a>
    </td>
  </tr>
</table>

### 🧭 使用技巧

<details>
<summary>🌍 <strong>首页</strong> · 地区筛选、综合与三网、列表视图</summary>

拖动地球查看分布，悬停地区标签可定位。点击地区，节点列表与分组数量会一起更新。按 <kbd>/</kbd> 搜索，按 <kbd>Esc</kbd> 清空关键词。

**同一台节点的两种视图** · 左图为综合延迟和丢包，右图分列电信、联通、移动。没有三网探测目标的节点会保留综合视图。

<p align="center">
  <a href="docs/screenshots/home-aggregate.webp"><img src="docs/screenshots/home-aggregate.webp" width="49%" alt="综合模式下的延迟和丢包"></a>
  <a href="docs/screenshots/home-isp.webp"><img src="docs/screenshots/home-isp.webp" width="49%" alt="三网模式下的运营商读数和回程线路"></a>
</p>

切到 **列表**，可逐行核对资源占用、实时网速与到期时间。

[![节点列表视图](docs/screenshots/home-table.webp)](docs/screenshots/home-table.webp)

</details>

<details>
<summary>📈 <strong>线路排查</strong> · 晚高峰回看与多节点对比</summary>

- **查时段**　点击网络质量页顶部的 24 段走势，回看对应时段的矩阵。开启「晚高峰」可只看北京时间 20:00–24:00 的采样。
- **比节点**　勾选 2–6 台节点，对比它们到相同探测目标的延迟、丢包。主控有重传数据时，还能查看首包重传。

[![香港、东京和洛杉矶节点的延迟对比](docs/screenshots/network-compare.webp)](docs/screenshots/network-compare.webp)

- **查线路**　在节点详情中选取最多 6 个探测目标，滑动查看同一时刻的读数。延迟图支持 P95 和 P99 参考线。

[![节点网络的多目标延迟与百分位参考线](docs/screenshots/node-latency.webp)](docs/screenshots/node-latency.webp)

</details>

<details>
<summary>🚦 <strong>服务监控</strong> · 当前故障与独立状态页</summary>

正在发生的故障置于列表顶部。下图中安装包分发服务中断，官网与开放 API 仍在运行。时间轴上的灰色代表缺少数据。

[![服务总览和进行中的中断事件](docs/screenshots/services.webp)](docs/screenshots/services.webp)

开启 **独立服务状态页** 后，主站导航、登录入口与站点页脚会隐藏。

</details>

## 📱 手机预览

[![移动端四屏预览，依次为首页、节点资源、网络质量和服务详情](docs/readme/mobile.webp)](docs/readme/mobile.webp)

<p align="center">
  <a href="docs/screenshots/mobile-home.webp">首页</a> · <a href="docs/screenshots/mobile-node.webp">节点</a> · <a href="docs/screenshots/mobile-network.webp">网络</a> · <a href="docs/screenshots/mobile-service.webp">服务</a>
</p>

## 🚀 快速安装

[**下载 v1.0.0 安装包 ↓**](https://github.com/CarterLeo652/dstatus-theme-obsidian-cosmos/releases/download/v1.0.0/obsidian-cosmos-1.0.0.zip) · 需要 **DStatus 2.26.12.011 或更高版本**。

<details>
<summary>📦 <strong>从源码打包</strong> · 需要 Node.js 20 或更高版本</summary>

```bash
git clone https://github.com/CarterLeo652/dstatus-theme-obsidian-cosmos.git
cd dstatus-theme-obsidian-cosmos
npm ci
npm run pack
```

使用 GitHub 的 **Download ZIP** 下载源码时，先解压，在项目目录执行最后两条 npm 命令。生成的安装包位于 `out/`。

</details>

1. **上传**　打开后台 **插件 → 已安装 → 主题 → 上传自制主题**，选择 `obsidian-cosmos-1.0.0.zip`。
2. **预览**　确认导航、节点与服务状态。访客可见的字段、页签和探测结果由主控设置与权限决定。
3. **启用**　确认后启用主题。需要临时查看官方界面时，访问站点的 `/?ds_theme=off`。

> [!IMPORTANT]
> 从内测版迁移时，首次公开版使用新 ID `obsidian-cosmos`，请重新安装、配置并启用，旧版设置不会自动迁移。
>
> **升级前请保留旧版安装包。** 上传相同 ID 的主题会替换已安装的版本，访客可能立即看到变化。

## 🎨 外观与动效

深空星海始终保持深色。站长可在后台的主题设置里调节外观。

- **配色**　强调色可选星金、冰蓝、星紫。监控状态色保持独立。
- **星空与地球**　调节星空亮度、密度与漂移速度，单独控制地球自转和悬停定位。
- **布局**　开启紧凑节点卡片，或隐藏地图、资源统计栏和吞吐量曲线。
- **动效**　「精简」停止星空和地球自动运动。「静止」还会关闭切页和数字缓动。系统的「减少动态效果」优先。

低功耗模式会减少粒子数量，限制背景与地球的绘制帧率及分辨率。[查看全部设置与默认值 →](settings.schema.json)

## 🛠️ 本地开发

<details>
<summary><strong>启动、联调与检查</strong> · React 19 / TypeScript / Vite / WebGL</summary>

安装依赖后运行 `npm run dev`，打开 [localhost:5173](http://localhost:5173/)。开发服务器会尝试连接本机 `5555` 端口的主控，未连接时使用离线沙箱。

```bash
# 指定联调主控
DSTATUS_TARGET=https://panel.example.com npm run dev

# 更新 SDK 类型
npm run types

# 构建并检查产物
npm run build
npm run check
npm run check:browser
```

- **异常状态**　沙箱地址加 `?__sandbox_fault=empty` 查看空站点。改为 `disconnect`、`error` 或 `denied` 可测试断线、加载失败或无权访问。
- **浏览器检查**　可用 `DSTATUS_CHROME_PATH` 指定 Chromium 可执行文件路径。

</details>

[SDK 指南](docs/SDK.md) · [常见配方](docs/配方.md) · [站长配置与访客功能](docs/官方功能清单.md)

---

<p align="center">由 <strong>Colex</strong> 设计与开发 · <a href="LICENSE">MIT</a> · <a href="public/NOTICES.txt">第三方许可</a> · <a href="https://github.com/CarterLeo652/dstatus-theme-obsidian-cosmos/issues">反馈问题</a></p>
