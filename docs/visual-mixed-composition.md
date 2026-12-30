# P2-3 第二轮 · 从取景框到纸样

2026-12-29。摄影工坊月会要连讲两件事，先辨认同一间工坊的四种取景，再决定在哪一步停下来看纸上效果。连讲时选 mixed。单独教居中和偏置时选 baseline，白底剪影已经够用。

## 同尺寸并排复核

[首轮](visual-key-pages.md)的满版图保住了一处细节，却挡住另一处。这次先指定不能丢的细节，再加景深。遮住正文，看右上工坊靠哪边、左下远景还能否认出门，再沿第 5 页的箭头找出哪一步出现纸样。

| 稿件     | 第 4 页取景                                                    | 第 5 页打样                                                                          |
| -------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| baseline | 屋顶和门清楚，右上靠左，左下最小。空白使边距最容易比较         | 中段较高且变色，能找到第二步。遮住标签后看不出打样对象                               |
| blocked  | 左坡盖住右上门和左下大半房身。保留失败稿                       | 与下面两版相同                                                                       |
| ridge    | 撤掉两侧前景。远山勾出天际线，右上屋顶接近山脊，仍要靠明暗分开 | 两侧箭头收窄，中央嵌入带明暗色条的纸样。门和屋顶重新出现                             |
| mixed    | 只在右下角加浅色坡面，四扇门均可见。近景右墙与坡面之间仍有空隙 | 右下斜边延续到纸样，工坊从取景对象变成打样对象。色条只示意明暗，不能据此判断实际纸纹 |

第 4 页固定工坊的位置、大小和门的中轴。最靠左的工坊从格内横坐标 88 开始，近景右墙止于 319，最终右坡从 350 开始。保留前景的依据是跨页辨认，山形本身没有增加取景知识。第 5 页探索稿的纸宽 320，盖住中间箭头的尖端。收至 212 后，两边都能看到棕色轮廓。两侧箭身高度从 640 减到 332，中心对齐纸样。以上均为绘图区千分坐标。

## 对照范围与检查

用[工坊样例](../tools/tests/fixtures/design-roadmap/studio-transfer.json)和同一份 Studio 计划。Editorial Photo 的 panoramic-band 内只换原生路径，保留调色板、页眉页脚、文字、讲稿和动画指令。第 6 页仍用平铺色块，避免把分类画成用量。第 5 页同时改变纸样和箭身，不能单独归因。blocked 是为隔离第 4 页遮挡而重建的反例，已采用修订后的第 5 页。

- baseline、ridge、mixed 通过标准 Create 机器检查。mixed 原生设计回读核对 94 个对象、1 张图表和 1 张表格，未报问题。四版第 1、2、3、6 页 PNG 逐字节相同。
- blocked 在本次运行被四条低级别 arrangement-imbalance 拦下，指向右坡。左坡遮门是看图发现的，不能用告警位置代替目检。
- 这是作者对静态候选的复核。没有独立读者测试、动画播放或本轮 PowerPoint 保存重开验证。新增路径独立可选，移动原有主体或改动画时需复核配套路径。未变更套件或默认选型。

## 复现

基于 ef79cdb8，xdoc 0.50.0 (80d3568d)。本机保留在 `.tmp/p23-MzGpCw/`，`review.jpg` 从上至下按表中顺序，左列第 4 页、右列第 5 页。探索稿 B1 保留宽纸样，B2 保留缩短左坡。用[实验脚本](../tools/visual-mixed-composition.mjs)从仓库根目录重建四版，最后一版预期需要复核。打开各目录的 `visual-evidence/candidate/slide-4.png` 与 `slide-5.png` 比较。

```bash
mkdir -p .tmp
run=$(mktemp -d .tmp/p23-XXXXXX)
export XDOC_FIELD_DATE=2026-12-29
node tools/visual-mixed-composition.mjs "$run/inputs"
for v in baseline ridge mixed blocked; do
  node pptx-nova/scripts/cli/create/run.mjs --deckkit editorial-photo \
    --content "$run/inputs/$v.json" --lock "$run/inputs/lock.json" \
    --choreography "$run/inputs/motion.json" --output "$run/$v.pptx" \
    --run-dir "$run/$v" --json > "$run/$v.log"
done
```
