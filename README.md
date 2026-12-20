[![深空星海 · Obsidian Cosmos](docs/readme/event-horizon.webp)](https://mjj.co.fo/)

<p align="center">
  <strong>DStatus 纯深色主题</strong> · 按地区查看节点，对比三网延迟，追踪服务故障
</p>

<p align="center">
  <img src="docs/readme/compatibility.svg" width="450" alt="深空星海 v1.0.1 · DStatus ≥ 2.26.12.011 · Theme SDK v1">
</p>

<p align="center">
  <a href="https://mjj.co.fo/"><strong>在线演示</strong></a> · <a href="https://github.com/CarterLeo652/dstatus-theme-obsidian-cosmos/releases">下载</a> · <a href="#安装与升级">安装与升级</a> · <a href="#主题设置">设置</a>
</p>

[![首页预览，按地区筛选节点，查看资源用量、实时吞吐量和三网质量](docs/screenshots/home.webp)](docs/screenshots/home.webp)

<p align="center">
  <sub>更多截图　<a href="docs/readme/mobile.webp">手机</a> · <a href="docs/screenshots/node-detail.webp">节点</a> · <a href="docs/screenshots/network-quality.webp">延迟矩阵</a> · <a href="docs/screenshots/network-compare.webp">线路对比</a> · <a href="docs/screenshots/service-status.webp">服务</a></sub>
</p>

## 安装与升级

1. [下载安装包](https://github.com/CarterLeo652/dstatus-theme-obsidian-cosmos/releases)或[从源码打包](#本地开发)。
2. 进入后台 **插件 → 已安装 → 主题**，点击 **上传自制主题**，选择 ZIP 文件。
3. 首次安装时，预览确认后启用。访问 `/?ds_theme=off` 可临时查看官方界面。

> **升级前请备份旧安装包。** 上传同 ID 的主题会替换现有版本，访客可能立即看到变化。

## 主题设置

在后台打开 **深空星海 → 设置**，可调整强调色、星空、动效和卡片密度。[查看全部 16 项设置](settings.schema.json)

**v1.0.1 支持为手机单独设置地图。** 两端都可以选择 3D 地球、2D 地图或关闭地图。

| 设置 | 默认值 | 示例 |
| --- | --- | --- |
| 地图显示方式 | 跟随系统 | 3D 地球 |
| 移动端地图 | 跟随主设置 | 2D 地图 |

屏幕宽度不超过 780 px 时使用移动端设置。关闭地图仍可按地区筛选，关闭站点的地区区块则会同时隐藏两者。

从旧版升级后，若地图仍然隐藏，选择 **跟随系统** 并保存即可沿用站点设置。

## 本地开发

使用 Node.js 20 或更高版本，在仓库根目录打包。

```bash
npm ci
npm run pack
```

安装包位于 `out/obsidian-cosmos-1.0.1.zip`。运行 `npm run dev` 可在本地预览。

[SDK 指南](docs/SDK.md) · [开发配方](docs/配方.md) · [站点配置](docs/官方功能清单.md) · [反馈问题](https://github.com/CarterLeo652/dstatus-theme-obsidian-cosmos/issues)

---

<p align="center">Colex · <a href="LICENSE">MIT</a> · <a href="public/NOTICES.txt">第三方许可</a></p>
