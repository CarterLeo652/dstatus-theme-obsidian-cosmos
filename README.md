[![深空星海 · Obsidian Cosmos，DStatus 纯深色监控主题](docs/readme/cover.webp)](https://mjj.co.fo/)

<p align="center">
  <strong>深空星海</strong> · DStatus 纯深色监控主题
</p>

<p align="center">
  <a href="https://mjj.co.fo/"><strong>在线演示</strong></a> · <a href="#安装与升级">安装</a> · <a href="#手机预览">手机预览</a> · <a href="#外观设置">设置</a> · <a href="#本地开发">开发</a>
</p>

[![首页的三维地球、在线节点、资源统计与三网卡片](docs/screenshots/home.webp)](docs/screenshots/home.webp)

**v1.2.3** · DStatus ≥ **2.26.12.011** · SDK **v1**

深空星海替换 DStatus 的访客首页、节点详情、网络质量和服务状态页。主控决定访客能看到哪些节点、字段和探测结果。所有界面截图均使用离线沙箱示例数据，点击图片可查看原图。

## 安装与升级

已有主题安装包可跳过构建。使用源码时，先准备 Node.js 20 或更高版本，在终端执行以下命令。

```bash
git clone https://github.com/CarterLeo652/dstatus-theme-obsidian-aura.git
cd dstatus-theme-obsidian-aura
npm ci
npm run pack
```

1. 在 DStatus 后台打开 **插件 → 已安装 → 主题**，点击 **上传自制主题**。
2. 选择 `out/obsidian-aura-1.2.3.zip`。GitHub 的 **Download ZIP** 只包含源码，需要先解压并在项目目录运行上面的两条 npm 命令。
3. 首次安装时，点击 **预览**，确认导航、节点和服务状态正常后再启用。

> **升级前请保留旧版安装包。** 上传同 ID 的主题会替换已安装版本，正在使用该主题的访客可能立即看到变化。需要临时查看官方前端时，可访问站点根路径 `/?ds_theme=off`。

## 地区筛选与节点卡片

拖动地球查看节点分布。鼠标停在地区标签上，地球会转向对应区域。点击地区后，节点和分组计数一起更新。按 `/` 可直接搜索节点，搜索框内按 `Esc` 清空关键词。

下图是同一台香港节点的两种读数。左侧 **综合** 显示延迟、丢包和近 24 小时走势。右侧 **三网** 分列电信、联通、移动，可以直接比较回程线路与各时段的质量。没有三网探测目标的节点仍显示综合读数。

<p align="center">
  <a href="docs/screenshots/home-aggregate.webp"><img src="docs/screenshots/home-aggregate.webp" width="49%" alt="综合模式，节点底部显示延迟、丢包和 24 小时趋势"></a>
  <a href="docs/screenshots/home-isp.webp"><img src="docs/screenshots/home-isp.webp" width="49%" alt="三网模式，同一台节点分别显示电信、联通和移动读数"></a>
</p>

<details>
<summary><strong>列表视图</strong> · 按行查看资源占用、实时网速和到期时间</summary>

[![首页切换到列表视图后的节点表格](docs/screenshots/home-table.webp)](docs/screenshots/home-table.webp)

</details>

## 网络质量

遇到某个时段延迟升高，可以从全网走势逐步查到具体线路。

1. 在 **网络质量** 页点击顶部 24 段走势中的一段，回看该时段的延迟矩阵。也可以开启 **晚高峰**，只看北京时间 20:00–24:00 的采样。
2. 展开节点行，切换 **延迟** 和 **丢包**。有重传数据时还可以查看 **首包重传**。按运营商合并适合看整体，按全部探测点展开可定位具体目标。
3. 开启 **对比**，勾选 2–6 台节点，比较它们在共同探测目标上的表现。

[![网络质量页展开香港节点，查看各探测点的历史曲线](docs/screenshots/network-quality.webp)](docs/screenshots/network-quality.webp)

<details>
<summary><strong>多节点对比</strong> · 香港、东京和洛杉矶到同一批探测点的延迟</summary>

[![三台节点按相同目标顺序并排对比延迟](docs/screenshots/network-compare.webp)](docs/screenshots/network-compare.webp)

</details>

## 节点详情

**概况** 把实时读数和历史曲线放在一起。带宽、CPU、内存与 SWAP 可切换时间范围，流量统计可按小时、日或月查看。用顶部的左右箭头切换节点，或从下拉列表直接选择。

[![节点概况中的硬件、实时流量、带宽和资源曲线](docs/screenshots/node-detail.webp)](docs/screenshots/node-detail.webp)

<details>
<summary><strong>节点网络</strong> · 在一台节点上对比最多 6 个探测目标</summary>

选择探测目标后，移动鼠标或在图表上滑动，可读取同一时刻的多条线路数据。延迟视图还可显示 P95 和 P99 参考线。

[![节点网络中的多目标延迟、百分位参考线及悬停读数](docs/screenshots/node-latency.webp)](docs/screenshots/node-latency.webp)

</details>

<details>
<summary><strong>IP 信息</strong> · 查看 IP 风险、流媒体和 AI 服务的可用性</summary>

此页签和检测结果取决于主控开放的功能及访客权限。双栈节点可以分别查看 IPv4 与 IPv6 的检测结果。

[![IP 信息页展示归属地、风险评分与各平台的检测结果](docs/screenshots/node-ip.webp)](docs/screenshots/node-ip.webp)

</details>

## 服务状态

总览把正在发生的故障放在服务列表上方。下图中，安装包分发节点发生中断，官网和开放 API 仍正常运行。时间轴的灰色区段表示没有数据。

[![五个服务的可用性时间轴和当前中断事件](docs/screenshots/services.webp)](docs/screenshots/services.webp)

<details>
<summary><strong>服务详情</strong> · 切换 24 小时、7 天和 90 天，回看响应时间及事件历史</summary>

[![单项服务近 7 天的可用率、平均响应时间、故障次数和事件历史](docs/screenshots/service-status.webp)](docs/screenshots/service-status.webp)

</details>

主控开启 **独立服务状态页** 后，主题会隐藏主站导航、登录入口和站点页脚。

## 手机预览

<p align="center">
  <a href="docs/screenshots/mobile-home.webp"><img src="docs/screenshots/mobile-home.webp" width="32%" alt="手机首页的地区筛选和立体地球"></a>
  <a href="docs/screenshots/mobile-node.webp"><img src="docs/screenshots/mobile-node.webp" width="32%" alt="手机节点详情中的带宽、资源曲线和 CPU 核心"></a>
  <a href="docs/screenshots/mobile-service.webp"><img src="docs/screenshots/mobile-service.webp" width="32%" alt="手机服务详情的可用性时间轴及响应曲线"></a>
</p>

从左到右依次为首页、资源曲线和服务详情。另可查看 [手机端网络质量矩阵](docs/screenshots/mobile-network.webp)。

## 外观设置

主题保持深色，系统切换浅色时也会保留黑色背景。站长可在后台的主题设置里调整以下选项。

| 想要的效果 | 对应设置 |
| --- | --- |
| 切换强调色 | 按钮和选中项可选星金、冰蓝、星紫，监控状态色保持独立 |
| 弱化星空 | 调低星空亮度、密度与漂移速度，也可以关闭星空 |
| 关闭悬停定位 | 关闭「悬停地区时定位地球」，地球自动旋转可单独设置 |
| 减少动效 | 选择「精简」可停止星空和地球自动运动，保留操作反馈。「静止」还会关闭切页和数值缓动 |
| 降低图形开销 | 开启低功耗模式，减少粒子数量，限制背景和地球的绘制帧率及分辨率 |
| 提高信息密度 | 开启紧凑节点卡片，或隐藏地图、资源统计栏、吞吐量曲线 |

访客系统的「减少动态效果」设置优先。所有选项及默认值见 [settings.schema.json](settings.schema.json)。

## 本地开发

项目使用 React 19、TypeScript、Vite 和 WebGL。安装依赖后运行 `npm run dev`，打开 [本地开发页](http://localhost:5173/)。开发服务器优先探测本机 `5555` 端口的主控，未连接时使用离线沙箱。

```bash
# 指定联调主控，替换为自己的地址
DSTATUS_TARGET=https://panel.example.com npm run dev

# 更新 SDK 类型
npm run types

# 先构建，再检查当前 dist 目录
npm run build
npm run check
npm run check:browser
```

- **异常状态**　沙箱地址后加 `?__sandbox_fault=empty` 查看空站点。改为 `disconnect`、`error` 或 `denied` 可测试断线、加载失败或无权访问。
- **浏览器检查**　如果找不到 Chromium，可用 `DSTATUS_CHROME_PATH` 指定可执行文件路径。
- **开发文档**　[SDK 指南](docs/SDK.md) · [常见配方](docs/配方.md) · [站长配置与访客功能](docs/官方功能清单.md)
