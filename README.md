<div align="center">

# Obsidian Cosmos · 深空星海

**专为 DStatus (`>= 2.26.10` · Theme SDK `0.4`) 打造的黑金深空天文台前端主题**

`obsidian-aura` · React 19 · TypeScript · Native WebGL · 60fps Unified Motion

</div>

---

## 视觉哲学与设计语言

**Obsidian Cosmos** 以深空天文观测仪为灵感，摒弃层叠卡片嵌套与刺眼高饱和霓虹，采用单一克制的黑金星光谱体系：

| 语义角色 | 色值 | 应用场景 |
| :--- | :--- | :--- |
| **虚空黑 Obsidian** | `#0a0a0b` | 深空画布基底与高透明玻璃面板 |
| **象牙骨白 Ivory** | `#eee9df` | 主标题、核心指标与精细发丝线分割 |
| **恒星暖金 Stellar Gold** | `#f0b35a` | CPU、下行速率、星图轨迹、激活焦点 |
| **星尘冰蓝 Starlight Ice** | `#7daef2` | 内存、上行速率、次级叠加曲线 |
| **星云暮紫 Nebula Violet** | `#a994e8` | 磁盘、SWAP 与存储挂载 |
| **烬火告警 Ember / Signal** | `#ff8a3d` / `#ff4d12` | 高负载、丢包、风控风险与离线态 |

---

## 核心特性

### 1. 原生 WebGL 宇宙星网与 3D 全球星盘
- **5.2 万星点 3D Cosmic Web（移动端 2.8 万）**：单次 GPU 绘制宇宙纤维星桥骨架、深空星云微尘与偶发金烬流星；随滚动沿 Z 轴平稳穿行，支持鼠标微视差、路由切换景深推进、后台标签页休眠与 `webglcontextlost` 自动恢复。
- **3D 正交地球 / 2D 星图（`StarMapGlobe`）**：接入 SDK 懒加载 `map` 模块绘制全球轮廓，支持惯性拖拽旋转、区域星群联动聚焦、大圆航线与 **60fps 连续亚像素流星光点 + 渐细光尾**，悬停星标实时展示区域在线数与聚合吞吐。

### 2. 全站统一 60fps 精密动效体系
- **共享 60fps 阻尼调度引擎（`smoothMotion.ts`）**：全站共用单条 `requestAnimationFrame` 循环与指数阻尼插值，直接更新 DOM（零 React 逐帧重渲染），数据稳定后自动休眠（空闲 0% CPU），完整兼容 `prefers-reduced-motion`。
- **连续流光光学仪表（`SmoothMeter` / `SmoothBar`）**：卡片 `CPU / MEM / DSK`、周期流量、列表视图资源列、详情页多核 CPU 矩阵与磁盘挂载条全面采用 60fps 连续流光进度条 + 炽白柔光端头，与滚动百分比同步滑行。
- **对称屏幕纵坐标样条形变（`InteractiveChart`）**：Fritsch-Carlson 单调三次贝塞尔样条 + 非线性幂压缩 Y 轴（避免高尖峰压扁低幅波动），切换时间范围或「延迟 ↔ 丢包」时在归一化屏幕空间双向完全对称形变，实时推送支持连续时间轴滚动。
- **全站编排与微交互**：
  - 桌面滚轮阻尼惯性平滑滚动（`smoothScroll.ts`）与首屏外卡片/面板错峰入场揭示（`scrollReveal.ts`）
  - 首页卡片/列表、流媒体平台网格、网络质量矩阵与目标芯片统一接入 **GPU FLIP 滑移 + 容器高度平滑插值（`FluidHeightBox` / `FluidCollapse`）**
  - 全站互斥选项卡统一采用 **WAAPI 驱动黑金流光滑动胶囊（`SlidingPillGroup`）**，异步拉取期间保留缓存不闪烁、首击即丝滑

### 3. 四大访客页面完整接管
- **首页（`HomePage`）**：顶部编辑式总览 Hero（实时滚动 `THROUGHPUT` 示波器、全网均延、星群筛选与 3D 星盘）、顶栏毛玻璃遥测胶囊与资产估值隐私开关、14 项排序、快捷键 `/` 搜索、卡片/列表双视图与综合/三网延迟切换。
- **节点详情（`NodePage`）**：3×3 节点概况矩阵、6 档带宽与资源曲线（含 SWAP）+ 多核 CPU 矩阵、三网及多目标延迟/丢包曲线（支持最多 6 条线路同屏多选对比）、流媒体与 AI 解锁四列发丝网格（支持常用 / AI 服务 / 已解锁 / 变化 / 全部与即时搜索）、IP 情报与风控信号、流量账本（自然月/账单周期 + 时/日/月趋势柱图）以及磁盘与网卡累计统计。
- **网络质量（`NetworkQualityPage`）**：全网 24 段健康走势（即时黑金悬停浮窗）、多周期切换、按运营商合并（支持逐列点击 `>` 展开下属探测点）与按全部探测点展开、晚高峰口径、异常节点筛选、多节点横向对比抽屉，以及行内手风琴展开多线路延迟/丢包曲线。
- **服务状态（`ServiceStatusPage`）**：完整支持站点模式与独立单页（`standalone`）模式；90 天/7 天/24 小时健康柱条配备即时黑金悬停浮窗，详情页支持多周期无闪烁切换、响应延迟曲线与故障事件记录。

---

## 安装与部署

1. 从 [Releases](https://github.com/CarterLeo652/dstatus-theme-obsidian-aura/releases) 下载（或本地执行 `npm run pack` 生成）`out/obsidian-aura-1.0.0.zip`。
2. 进入 DStatus 管理后台 **「插件」页 › 上传自制主题**，选择该 zip 包。
3. 点击 **「预览」** 仅对当前管理员生效，确认无误后点击 **「启用」**。
4. 如需临时切回官方前端排查，在站点任意地址后附加 `?ds_theme=off` 即可。

---

## 本地开发与打包

```bash
# 安装依赖
npm install

# 启动本地开发（默认代理 http://localhost:5555，可替换为任意带 SDK 的主控地址）
DSTATUS_TARGET=https://your-dstatus-site.example npm run dev

# 严格类型检查
npx tsc --noEmit --noUnusedLocals --noUnusedParameters

# 生产构建并打包为可上传的 zip（输出至 out/obsidian-aura-1.0.0.zip）
npm run pack
```

开发调试时可在地址栏附加 `?ds_mock=<场景>` 验证各类边缘状态：`offline`、`empty`、`error`、`disconnect`、`nodes&ds_mock_nodes=40`、`network-off`、`warning`、`expiring`、`unlimited`、`denied`。

---

## 项目结构

```text
src/
├── App.tsx                       # 路由容器、页面切换方向感知与平滑滚动挂载
├── main.tsx                      # SDK 初始化与首屏就绪上报入口
├── sdk.ts                        # DStatusTheme SDK 访问封装与 React 订阅 Hook
├── dstatus-theme.d.ts            # DStatus Theme SDK 0.4 类型定义
├── components/
│   ├── CosmicWebGL.tsx           # 原生 WebGL 5.2 万星点 3D 宇宙纤维网
│   ├── StarMapGlobe.tsx          # 3D 正交地球 / 2D 星图与连续流星弧线
│   ├── CommandHero.tsx           # 首页总览 Hero 与 60fps 吞吐量示波器
│   ├── Header.tsx / Footer.tsx   # 顶栏遥测胶囊、资产明细弹层与页脚
│   ├── NodeGrid.tsx              # 首页卡片 / 列表视图与 FLIP 布局编排
│   ├── InteractiveChart.tsx      # 对称纵坐标形变样条图表与交互游标
│   ├── SmoothTelemetry.tsx       # 60fps 滚动数值、连续流光条与微波形组件
│   ├── SlidingPillGroup.tsx      # WAAPI 驱动滑动胶囊容器
│   ├── FluidHeightBox.tsx        # 高度平滑插值容器与平滑折叠组件
│   ├── TitaniumSelect.tsx        # 黑钛下拉选择器
│   └── RegionFlag.tsx            # 区域旗帜渲染
├── pages/
│   ├── HomePage.tsx              # 访客首页
│   ├── NodePage.tsx              # 节点详情页
│   ├── NetworkQualityPage.tsx    # 网络质量延迟矩阵页
│   └── ServiceStatusPage.tsx     # 服务状态总览与详情页
├── utils/
│   ├── smoothMotion.ts           # 全局单 rAF 指数阻尼调度器
│   ├── smoothScroll.ts           # 桌面滚轮阻尼平滑滚动
│   ├── scrollReveal.ts           # 视口滚动错峰揭示 Hook
│   ├── flipGrid.ts               # 通用 GPU FLIP 网格/列表动画 Hook
│   ├── spline.ts                 # Fritsch-Carlson 单调三次贝塞尔样条算法
│   └── metrics.ts                # 区域名称映射与状态色调计算
└── styles/
    └── aura.css                  # 全局深空黑金样式与微交互定义
```
