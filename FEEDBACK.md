# DStatus 主题 SDK 反馈

## SDK 1.1.0

- `networkQuality.curvePriority` 支持 `region`，但 `NetworkTarget` 未提供独立地区字段。主题按目标分组排序，分组为空时使用目标名，结果取决于站长的命名。希望提供目标地区或直接提供地区排序顺序。

## 预览版记录

以下情况在访客 SDK `0.4.0-preview.16` 出现。

- **页内时段切换**。在节点图表处用 `router.navigate(router.href(...))` 更新 `query.range` 时，宿主会执行换页转场，并滚回页顶或页签锚点。主题用 SDK 生成时段链接，在当前历史条目更新选中的时段。顶栏导航和浏览器跨页历史仍交给 SDK。建议给 `navigate` 增加页内筛选选项，允许保留滚动并跳过本次整页截图。
- **实时和历史探测目标的对应关系**。同一公开节点中，实时读数的 `targetId` 与历史查询返回的 `target.id` 可能属于不同标识空间。同名目标会让名称匹配产生歧义。建议两处提供共同的公开标识，以便主题从实时目标准确定位到其历史和组合统计。
- **快速返回时的转场取消**。在移动 WebKit 里打开节点后立即返回，页面能正确回到首页，但控制台可能收到未处理的 `AbortError`。宿主路由在下一次导航中调用前一次转场的 `skipTransition()`，此时 `ViewTransition.ready` 可能被拒绝。建议宿主在创建转场时处理这个取消结果，并继续报告其他异常。
- **首页历史读数的独立分档**。`NetworkBucket.severity` 返回延迟和丢包的综合严重度。建议同时提供每小时的 `latencySeverity` 与 `lossSeverity`。主题绘制两种指标各自的历史时可以直接沿用官方分档。
- **资产口径偏好的持久化**。调用 `preferences.assetDisplay.set("created")` 后，当前会话内 `preferences.assetDisplay.get()` 立即变为 `"created"`，但未写入 `localStorage`（刷新页面后恢复为 `"remaining"`，而同浏览器下的 `preferences.pinnedNodes` 可正常持久化）。主题当前额外通过 `ds.storage` 同步回写作为临时兜底，建议在宿主 SDK 中补齐 `assetDisplay` 的本机存储与启动恢复。
- **服务状态历史桶与 IP 风险等级口径**。① `serviceStatus.overview` / `history` 中存在 `availabilityPct: 100`、`coveragePct: 100`、`incidentCount: 0`、响应 16–19 ms 的桶却返回 `state: "degraded"`（官方前台同数据全部渲染为绿色正常），建议统一两处桶状态判定；② `ipInfo.risk` 在 `score: 100`、`state: "known"` 时可能返回 `level: "unknown"`（官方前台显示为极高风险），建议直接输出对应的风险分档。
