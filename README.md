# Obsidian Cosmos · 深空星海 (`obsidian-aura`)

专为 **DStatus (`>= 2.26.10`, Theme SDK `contract 0.4`)** 打造的深空天文台前端主题。

## 核心特性
- **原生 WebGL 3D Cosmic Web 星网**：单次 GPU 渲染 5.2 万星点（移动端 2.8 万）、3D 宇宙纤维星桥骨架、深空星尘光晕与偶发金烬流星，支持滚动 Z 轴星际穿行、鼠标微视差、路由正向跃迁脉冲、页面隐藏自动暂停与 `webglcontextlost` 休眠唤醒自恢复。
- **深空星光谱配色体系**：虚空黑 `#0a0a0b` × 象牙骨白 `#eee9df` × 恒星暖金 `#f0b35a`（CPU/下行）× 星尘冰蓝 `#7daef2`（内存/上行）× 星云暮紫 `#a994e8`（硬盘/SWAP）× 深空冰青 `#6bc4d6`（低延迟与健康态）。
- **多层级精细交互**：三段式首屏开镜揭示、路由层级方向感知过渡、顶栏磁浮滑动游标、卡片指针追迹星光边 + 悬停点火轨道信号环、网络质量手风琴展开。
- **全量官方实用遥测**：首页 14 项排序、星标置顶、列表表头排序、顶栏实时链路感知与资产估值明细弹层；节点详情 6 档单调贝塞尔样条曲线（含 SWAP）、横向多核 CPU 仪表阵、时/日/月流量趋势柱图、磁盘 IO / 网卡 / IP 属性信号 / 流媒体与 AI 分类筛选；网络质量 24 段全网走势、晚高峰口径与多节点 PK 对比；服务状态故障横幅。

## 开发与打包
```bash
# 类型检查
npx tsc --noEmit --noUnusedLocals --noUnusedParameters

# 构建并打包为可上传的 zip（输出至 out/obsidian-aura-1.0.0.zip）
npm run pack
```

## 目录说明
- `AGENTS.md` / `GEMINI.md` / `docs/`：DStatus 主题开发与 SDK 契约规范文档
- `src/dstatus-theme.d.ts`：官方 Theme SDK 0.4 类型定义
- `src/components/CosmicWebGL.tsx`：3D 宇宙纤维网 WebGL 引擎
- `src/utils/spline.ts`：Fritsch-Carlson 单调三次贝塞尔样条引擎
- `src/styles/aura.css`：全局视觉与微交互样式表
- `out/obsidian-aura-1.0.0.zip`：成品主题包（DStatus 后台「插件」页直接上传使用）
