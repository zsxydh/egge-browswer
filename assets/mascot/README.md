# 蛋仔形象

主页（新标签页）用的四只蛋仔，由 `tools/mascot.ps1` 生成。

| 文件 | 说明 |
| --- | --- |
| `egg-a.png` | 露营款：米色渔夫帽 + 浅绿背心，默认 |
| `egg-b.png` | 太空款：白色太空服 + 玻璃头盔，抬手打招呼 |
| `egg-c.png` | 棒球款：蓝色球帽 + 耳机 + 运动外套，双手插兜 |
| `egg-d.png` | 学院款：深蓝学士帽 + 圆眼镜 + 小披风，抱书 |
| `*-96.png` | 同上，96×96 白底，尺寸与 `assets/ui` 的图标一致 |

- 透明版 256×256，白底版 96×96。
- 重新生成：原图放进 `icons/mascot-src/`，跑 `powershell -File tools/mascot.ps1`。
  脚本会从边缘洪泛抠掉白底、按主体裁成正方形、补 16% 留白，再导出两套尺寸。
- 想加新蛋仔：放进 `icons/mascot-src/`，跑脚本，再把 id 加进 `theme/theme.json` 的 `home.list`。

动画定义在 `src/renderer/pages/pages.css`：`mascotIn`（入场：从上方掉下、压扁弹两下）、
`mascotIdle`（待机浮动）、`mascotWiggle`（悬停抖动）、`mascotOut`（离场：跳起缩小旋转消失）。
