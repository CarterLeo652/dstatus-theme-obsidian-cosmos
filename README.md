# Obsidian Cosmos · 深空星海

一款黑金配色的 DStatus 访客主题。在星图上看服务器分布，点进节点看资源曲线和线路延迟，也能从服务状态页回看一次中断持续了多久。

[下载 1.0.0 安装包](https://github.com/CarterLeo652/dstatus-theme-obsidian-aura/releases/download/v1.0.0/obsidian-aura-1.0.0.zip) · [安装主题](#安装主题) · [手机预览](#手机预览) · [本地开发](#本地开发)

[![深空星海桌面首页，展示全球节点星图、集群总览和服务器卡片](docs/screenshots/home.webp)](docs/screenshots/home.webp)

## 节点详情

点开一台服务器，在「三网及目标延迟」里可以叠加最多六条线路。选取两条线路看尖峰是否同一时间出现，或切到「丢包」核对同一时段的记录。点「全部目标」即可回到总览。

[![节点详情中选取两条探测线路，在同一张图上对比延迟](docs/screenshots/node-latency.webp)](docs/screenshots/node-latency.webp)

## 网络质量与服务状态

| 网络质量 | 服务状态 |
| --- | --- |
| [![网络质量页，展开运营商探测点和节点延迟曲线](docs/screenshots/network-quality.webp)](docs/screenshots/network-quality.webp) | [![单个服务的近 24 小时状态条、可用率和响应延迟](docs/screenshots/service-status.webp)](docs/screenshots/service-status.webp) |
| 按运营商查看全网节点的延迟，展开节点可追踪具体探测线路。 | 沿时间轴查看服务可用性，点进单项服务可查看响应曲线和近期故障。 |

## 手机预览

<p align="center">
  <a href="docs/screenshots/mobile-home.webp"><img src="docs/screenshots/mobile-home.webp" width="38%" alt="手机首页，显示节点总览和全球星图"></a>
  &nbsp;
  <a href="docs/screenshots/mobile-node.webp"><img src="docs/screenshots/mobile-node.webp" width="38%" alt="手机上的节点详情与资源监控曲线"></a>
</p>

## 安装主题

适用于带主题 SDK 的 **DStatus 2.26.10 及以上版本**。

1. 从 [GitHub Releases](https://github.com/CarterLeo652/dstatus-theme-obsidian-aura/releases/tag/v1.0.0) 下载 `obsidian-aura-1.0.0.zip`。从源码打包时，在仓库根目录运行 `npm ci` 和 `npm run pack`，安装包会生成在 `out/`。
2. 打开 DStatus 后台的 **插件 → 上传自制主题**，直接选择 ZIP。
3. 点 **预览** 查看自己站点的效果，确认后再点 **启用**。

要和官方界面对照，可用 `/?ds_theme=off` 访问首页。

## 本地开发

在仓库根目录安装依赖并启动预览。下面的命令连接本机 5555 端口的 DStatus 主控，使用远程主控时替换为对应地址。

```bash
npm ci
DSTATUS_TARGET=http://localhost:5555 npm run dev
```

打开 `http://localhost:5173`。要检查边缘状态，可以在开发地址后加 `?ds_mock=offline` 查看全部离线的首页，或用 `?ds_mock=empty` 查看空列表。

[主题 SDK](docs/SDK.md) · [开发配方](docs/配方.md) · [站长配置与访客功能](docs/官方功能清单.md)
