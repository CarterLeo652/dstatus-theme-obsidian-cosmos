# ![深空星海 · Obsidian Cosmos](docs/readme/cover.webp)

<p align="center">
  <strong>DStatus 的黑金服务器监控主题</strong><br>
  在星图上找到服务器，看看哪条线路开始变慢、一次服务中断持续了多久。
</p>

<p align="center">
  <a href="https://mjj.co.fo/"><img src="docs/readme/demo.svg" width="90" alt="在线演示"></a>
  <a href="#安装主题"><img src="docs/readme/install.svg" width="90" alt="安装主题"></a>
  <a href="#手机预览"><img src="docs/readme/mobile.svg" width="90" alt="手机预览"></a>
</p>

## 全球节点星图

拖动三维地球，点选地区标记，首页就会筛出当地的服务器。再点一次即可回到全网。想找出最忙的机器，可以切换到列表，按 CPU 负载或内存占用排序。

[![桌面首页，右侧是金色节点地球，下方是实时资源指标和服务器卡片](docs/screenshots/home.webp)](docs/screenshots/home.webp)

## 三网延迟对照

点进一台服务器，打开「三网及目标延迟」。默认选中「全部目标」，图上最多叠加六条线路。选两个目标，对照它们的延迟尖峰。切到「丢包」，就能核对同一时段有没有掉包。

[![节点详情中的双线路对照，两条不同颜色的曲线共用一条时间轴](docs/screenshots/node-latency.webp)](docs/screenshots/node-latency.webp)

## 网络质量与服务状态

<details>
<summary><strong>网络质量</strong>　按运营商追踪线路波动</summary>

勾选两到六台节点，横向比较不同机房的表现。想知道一条线路是不是只在晚上变慢，可以打开「晚高峰」，专看北京时间 20:00–24:00 的数据。

[![网络质量页，按运营商排列的探测点与展开的节点曲线](docs/screenshots/network-quality.webp)](docs/screenshots/network-quality.webp)

</details>

<details>
<summary><strong>服务状态</strong>　沿时间轴回看一次中断</summary>

点进单项服务，查看可用率、响应耗时和最近的故障记录。

[![服务状态详情，上方是可用性时间轴，下方是响应耗时曲线](docs/screenshots/service-status.webp)](docs/screenshots/service-status.webp)

</details>

## 手机预览

左图是首页的节点总览，右图是单台服务器的资源曲线。点图可以查看原尺寸。

<p align="center">
  <a href="docs/screenshots/mobile-home.webp"><img src="docs/screenshots/mobile-home.webp" width="39%" alt="手机首页，显示全球星图、节点数和集群用量"></a>
  &nbsp;
  <a href="docs/screenshots/mobile-node.webp"><img src="docs/screenshots/mobile-node.webp" width="39%" alt="手机节点详情，显示 CPU、内存和网络历史曲线"></a>
</p>

## 安装主题

适用于带主题 SDK 的 **DStatus 2.26.10 及以上版本**。如果手头已有主题 ZIP，可以直接从第 2 步开始。

1. 准备主题 ZIP。在仓库根目录执行以下命令，安装包会生成在 `out/obsidian-aura-<版本号>.zip`。

   ```bash
   npm ci
   npm run pack
   ```

2. 打开 DStatus 后台的 **插件 → 上传自制主题**，选择生成的 ZIP。
3. 点 **预览**，用自己站点的数据看一遍。确认后点 **启用**，访客就能看到新主题。

访问 `/?ds_theme=off` 可以对照官方前端。主题发布记录可在 [GitHub Releases](https://github.com/CarterLeo652/dstatus-theme-obsidian-aura/releases) 查看。

## 本地开发

安装依赖后，指定 DStatus 主控地址并启动预览。

```bash
DSTATUS_TARGET=http://localhost:5555 npm run dev
```

打开 `http://localhost:5173`。在开发地址后加 `?ds_mock=offline` 可以看全部离线的首页，`?ds_mock=empty` 可以看没有节点时的样子。

[主题 SDK](docs/SDK.md) · [开发配方](docs/配方.md) · [站长配置与访客功能](docs/官方功能清单.md)
