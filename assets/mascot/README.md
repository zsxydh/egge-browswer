# 蛋仔形象

主页（新标签页）用的蛋仔，全部是从参考图里抠出来的原始形象，不是重绘。

| 文件 | 形象 |
| --- | --- |
| `egg-a.png` | 黄色剑士：举剑、背后红披风，默认 |
| `egg-b.png` | 蓝色棒球：耳机 + 蒙面围巾 |
| `egg-c.png` | 粉色忍者：星星眼 + 护目带 |
| `egg-d.png` | 绿色学院：睡帽 + 睡袋 |
| `egg-e.png` | 黑紫忍者：双刀 + 紫色围巾 |
| `*-96.png` | 同上，96×96 白底，尺寸与 `assets/ui` 的图标一致 |

## 处理流程

1. 从原图裁出单个角色 → `icons/mascot-src/raw/`
2. 抠图（mediakit `remove-image-background`，scene=general）→ `icons/mascot-src/cut/`
3. `powershell -File tools/mascot-cut.ps1`：按 alpha 找包围盒、裁正方形、补 10% 留白，
   导出 256 透明与 96 白底两套。

想加新蛋仔：抠好的 PNG 放进 `icons/mascot-src/cut/`，在 `tools/mascot-cut.ps1` 的 `$map` 里加一行，
跑脚本，再把 id 加进 `theme/theme.json` 的 `home.list`。

动画在 `src/renderer/pages/pages.css`：`mascotIn`（入场：掉下来压扁弹两下）、
`mascotIdle`（待机浮动）、`mascotWiggle`（悬停抖动）、`mascotOut`（离场：跳起缩小旋转消失）、
`mascotAct`（点击：压扁→弹起→回弹）+ `sparkOut`（点击冒星星）+ `sayPop`（说话气泡）。

## 想上真动画（序列帧）

不用改代码：把帧图按这个结构丢进去就会自动播——

```
assets/mascot/anim/<id>/0.png
assets/mascot/anim/<id>/1.png
assets/mascot/anim/<id>/2.png   …（按数字顺序，最多读 40 张）
```

`<id>` 对应 `egg-a` ~ `egg-e`。`pages.js` 的 `initMascot()` 启动时会探测
`/asset/mascot/anim/<id>/0.png` 起是否连续存在，点蛋仔时优先播这套帧，
播完自动切回静态图；没有帧图就走 CSS 动作那套。帧建议 256×256 透明底、14fps 左右。
