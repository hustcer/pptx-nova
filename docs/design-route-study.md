# 三页路线试点与两份基线

2026-12-26，运行 `m2-xFvkti`。本次验证一个具体问题。把运输路线由 B → C → D 改为 B → D，能否让读者看见被跳过的复核点，同时保留一份能在 PowerPoint 中继续编辑的原生文档？

**工程结果**　[原路线](../tools/tests/fixtures/design-roadmap/route.json)与[替代路线](../tools/tests/fixtures/design-roadmap/alternate-route.json)共用已有的 `cartesianSceneSlide`。只有主路线完成逐页设计复核和 Create 发布。其余文件是比较候选。以下为工程验证和作者观察，独立读者的答题时间、偏好和 PowerPoint 宿主拖拽仍待验证。

## 先冻结，再比较

同题的 A、B 使用相同输入、文字、页数、Cartesian 2.2.0 和静态阅读模式。[对照稿](../tools/lib/route-baseline.mjs)只用旧有节点能力。第一次对照把左右站点分别等分，删除 C 会导致其他站点横移。第二次按原坐标保留间隔，把这个修正纳入 A。随后才实现新的路径绘制。xdoc 从 `0.39.0 (8068e000)` 变更到 `0.39.0 (62108557)` 后重跑两页探针和 A。两份 A 的候选哈希与变更前相同，以下比较只用后者。

| 运行             | 内容           | 生成耗时 | Create 阶段调用 | 原生对象与结果                                        |
| ---------------- | -------------- | -------: | --------------: | ----------------------------------------------------- |
| A3/operations    | 六页运营复盘   |  2579 ms |              11 | 首尾估算 7200 → 2790，四张原生图表                    |
| A3/route         | 三页场地对照   |  2184 ms |              10 | 用节点与箭头文字表达顺序，末页保留 C 的空位           |
| route7/route     | 原题三视图     |  2141 ms |              10 | 11 条自由路径，2 条绑定连接符，发布输出与候选字节一致 |
| route7/alternate | 四站出货路线   |  1949 ms |              10 | 8 条自由路径，2 条连接符，绕过的站改为 D              |
| photos7/earth    | 地球影像归档   |  3186 ms |              10 | 10 条连接符、2 个原生图片对象，复审为 R               |
| photos7/rise     | 替换影像与取景 |  2111 ms |              10 | 36 个无关对象逐项相同，第 3 页 PNG 哈希相同           |

[测量记录](../tools/tests/fixtures/design-roadmap/measurements.json)保存完整输入与候选 SHA-256、字体和风险计数。环境为 macOS、Node 24.23.0、字段日期 2026-12-26。文案和布局由 Codex 手工编排后冻结，复跑不调用生成模型，无采样参数。每稿调用一次 Create，运营稿另调用一次 story。阶段数来自 Create 的 phases，包含内置能力探针，不包括两页实验、编辑试验、人工检查和发布。墙钟从样例写盘到候选检查完成，包含运营规划子进程，路线输入在计时前已准备，构建阶段会重算。单次耗时不能说明性能收益。

- **内容与布局**　两版文字都指出 C。A 的概览能读出顺序，绕行的方向主要靠说明。B 在相同文字下把 C 放在折返点，末页两侧保留相同坐标系。中页改用交接顺序，留白较多。三页共用宽区域触发构图重复提示，保留相同标题轴便于翻页对照。
- **字体与渲染**　正文为 Inter、Arial Unicode MS，标题为 Playfair Display、Songti SC。保留四条字体栈回退提示。运营稿实测有 Inter 到 Arial Unicode MS 的字形回退。六份候选的 vision 高、中、低均为零，最终各轮 canonical findings 均为空。未以字体声明推断跨机效果。
- **失败记录**　初版照片的来源行与局部裁切出现文字对比度无法确认。把署名移至上方标签，局部框收至 2.72 英寸，再验原图和替换图，保留标准对比度检查。早期样稿和失败报告留在本轮临时目录。自动化反例覆盖过密站点、线穿过无关站、错误绕过对象、反向命令、过长标签、旧映射和外部路径。

## 实现范围与编辑边界

[规划与构建](../pptx-nova/scripts/lib/create/route-study.mjs)只处理三至五站、单一方向、略去一个中间站的提案。任务提供有序 ID、地点标签、位置依据、焦点、文案与图注。`copyFor` 保存文案所依据的站点顺序、名称和绕过对象。任一项改变，必须先复核三页文案再更新绑定。此检查不能判定自由文案的语义真伪。

原案与提案共用最多 12 个节点槽，文字按 Cartesian 实际容量检查。沿用 `wide.regions.stage`，试点样式与专用照片槽由 [Cartesian 展品模块](../pptx-nova/assets/deckkits/cartesian/exhibit.mjs)定义。仅试点锁可绑定 `route.subject`，普通页型的 `imageSlots`、选型和套件版本保持不变。开发工具依次写出大纲、锁和内容，Create 核对原生创作及箭头能力后向 build 传入同一份锁，check-lock 重算并核对完整 patch。不要给普通任务手写标记或传入任意操作。

1. `schematic` 和 `plan` 采用向右、向下递增的同单位坐标。前者必须标注示意，后者要求声明 `survey` 并给出 `source.reference`。用同一缩放因子保持方向与比例。箭头和两翼在一条独立 freeform 内，按站点边缘收短，拒绝出界和遮挡。此试点不会自动绕障或验证现场坐标真伪。
2. 局部只显示焦点及相邻两站。无平面坐标的 `topology` 全程用逻辑连接符。矩形右侧 site 3 连到下一站左侧 site 1。[回读](../pptx-nova/scripts/lib/create/route-readback.mjs)核对形状 ID、站点、箭头方向、实际端点与自由路径命令。对照页两个面板以完整原案计算范围，删除极值站也不重新缩放。
3. `deck_lock.json` 中的 `routeStudy.views` 将逻辑 ID 关联到每页实际对象名。每个图片视图保存素材摘要、归一化锚点、裁切边和目标框。照片与图外流程分区。无可靠锚点时保留全图，用外部编号说明。只在试点中使用接近正方形的 JPEG，校验文件、包内媒体和裁切。主场地为合成示意，真实照片用于另一题材的取景验证。
4. [编辑试验](../tools/lib/route-edits.mjs)把第 2 页 C 下移 0.42 英寸，两端分别移动 384048 EMU，保持绑定。第 1 页 C 右移 0.18 英寸后，独立线条仍在原位，移动稿仅用作反例。实际改稿应从坐标重新生成物理路径。照片替换从源重建两次，未对用户手改文件做自动合并。

## 提交前复核

运行 `deckkit-cartesian-ynrceR/replay` 使用同一二进制和字段日期。补入文案绑定后，输入摘要另记在测量记录的 `replay` 中。六份 PPTX 及 21 张逐页 PNG 与上表逐字节相同。本轮仅验证候选，没有复用原稿的发布授权。

- 把 A → B 的形状水平翻转，局部命令和外框仍会一致。回读现在同时检查包内变换、可见性和线条，翻转、隐藏、零线宽均被拦截。照片沿实际图片对象的嵌入关系核对媒体，断开的引用也被拦截。
- 换线后按逻辑 ID 对照站点中心、文字和页眉来源，三页 PNG 都改变。移动前后同用 144 DPI，前两页改变，末页一致。换图也只有前两页改变。
- Cartesian 两组 benchmark 与改动前逐字节比对 PPTX 一致，required-live delivery 通过。完整 golden 的标准对比度检查和十页逐页复核通过。额外检查旧 `native-exhibits` 样例时，第 5 页漏斗图有四项高风险对比度问题，第 8 页公式有一项待复核。两轮报告相同，该样例仍不可据此发布。

## 复跑

在仓库根目录运行，每次创建新目录。先按[两页实验](generative-deck-design.md#九可复跑的最小实验)核实当前二进制。以下命令以本轮日期为准。

```bash
mkdir -p .tmp
run_dir=$(mktemp -d "$PWD/.tmp/route-study-XXXXXX")
export XDOC_TEST_BIN="$(command -v xdoc)" XDOC_FIELD_DATE=2026-12-26
node tools/route-study.mjs baseline "$run_dir/A"
node tools/route-study.mjs route "$run_dir/B"
node tools/run-tests.mjs workflows/route-study.test.mjs
```

查看各稿的 `study.json`、`create-run-summary.json`、`visual-evidence/review.html` 和 `B/route/movement.json`。核对 `B/route-comparison.json`，逐页比较 `original-preview` 和 `moved-preview`。脚本停在机器检查通过的候选，只有完成[逐页复核](../pptx-nova/references/create/create-runner.md)后才允许 finalize。版本、字体或素材改变时另记一轮。

照片为 NASA 的 [Apollo 17 地球照片](https://commons.wikimedia.org/wiki/File:The_Earth_seen_from_Apollo_17.jpg) 和 [Apollo 8 地出照片](https://commons.wikimedia.org/wiki/File:NASA-Apollo8-Dec24-Earthrise.jpg)，用于[教育和信息展示](https://www.nasa.gov/nasa-brand-center/images-and-media/)。按[素材清单](../tools/tests/fixtures/design-roadmap/photos.json)的 URL 获取原文件，不随仓库分发。下载摘要必须匹配。第二个文件在 JPEG 结束标记后有两个多余字节，工具只在验证该固定下载后移除副本中的尾部字节，再校验嵌入摘要。将两份原件分别命名为 `earth.jpg`、`rise.jpg`。

```bash
export ROUTE_STUDY_PHOTOS="$run_dir/photos"
mkdir "$ROUTE_STUDY_PHOTOS"
for name in earth rise; do
  url=$(node -p "require('./tools/tests/fixtures/design-roadmap/photos.json')['$name'].url")
  curl -fLsS "$url" -o "$ROUTE_STUDY_PHOTOS/$name.jpg"
done
node tools/route-study.mjs photos "$run_dir/transfer" "$ROUTE_STUDY_PHOTOS"
node tools/run-tests.mjs workflows/route-study.test.mjs
```

核对 `transfer/photo-comparison.json`。正式盲评仍按[路线图](design-roadmap.md#4-第一阶段推广条件)分配不同读者，隐藏方案来源，记录谁被绕过、能否推算时长及答对用时。
