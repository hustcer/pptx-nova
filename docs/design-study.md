# 从两份试稿到一次可复核的设计选择

2026-12-26 · [路线图 M0、M3](design-roadmap.md) · 运行 `m3-r2Pcdu/reviewed`

两份短稿都走完了选稿、修订、整稿重建和逐页审查。**我在运营稿保留双图，在场地稿把对照移到第一页。** 两次选择都付出了代价，前者要读两种单位，后者要在首屏辨认九个站点。独立读者能否从中受益，仍需盲评。现阶段只在仓库维护工具中试用，保持默认 Create 和 DeckKit 选型不变。

## 两次选择是怎么做的

### 运营复盘，读者要能核对两条趋势

第 2 页已画请求量，第 3 页讲成功率。第 4 页若只画全宽失败次数，末季深色柱最醒目，但轮廓重复第 2 页，读者还要从文字找回请求量方向。双图把同一季度顺序放在一起，能同时看到请求量上升和估算失败次数下降。两图各自从零开始，左轴为千次，右轴为次，只比较方向。

第一轮窄栏挤断了数字，第 4 页还出现 `rendered-contrast-unverified`。保留该反例，改用全宽单图参与选稿。两版通过检查后，双图仍要求读者心算差值。修订只把第 4 页标题补成“估算失败次数减少 4410 次”，同步备注。7,200 − 2,790 可从原数据复算。把 Q4 成功率改为 97% 时，计划中的标题和备注都转为“增加 2100 次”。次数不能推出人数。

### 场地路线，先发现差异，再追问责任

沿路径稿先看全貌和局部，到第 3 页才知道提案改变了什么。对照稿让原路线与提案同时出现，左侧折返处有 C，右侧同一位置留空，B 直达 D。首屏站名变小，第 2 页用整页原图核对位置。重排后按实际页重新绑定节点与连接点，示意坐标不能用于测算节省时间。

第 3 页再次出现 C，容易让人误以为提案仍有复核。修订把标题改成“绕过 C 后，谁来复核？”，正文点明图中是原有交接，提案的复核责任尚未确定。保留原有两条绑定线。前两页 PNG 未变。

### 哪些证据可以复查

[本轮记录](../tools/tests/fixtures/design-roadmap/design-observations.json)保留两次选择的理由、修订前后的观察、输入和文件摘要、逐页 PNG 摘要、字体及耗时。Node 24.23.0，xdoc 0.50.0 (62108557)，字段日期 2026-12-26。回放用冻结输入，模型调用为零。实际渲染中 Arial Unicode MS 声明 700、解析到 400，运营稿部分 Inter 字符回退至 Arial Unicode MS。检查标题层级时以原图为准。

每份修订仅目标页的 PNG 变化。新目录重建的内容、patch、PPTX 和逐页图像均与所选版本一致。两份旧审查移用到新目录均被拦截。重新查看 9 页并分别完成标准 Create 审查后，两份输出均为 `delivered`。本轮覆盖静态阅读稿，未验证 PowerPoint 宿主，也没有独立读者票。

| 题目 |   单次 A | 首次各次 Create，毫秒                                 | 合计与倍率         | Create 次数 / 阶段数 | 复用后单次重建    |
| ---- | -------: | ----------------------------------------------------- | ------------------ | -------------------- | ----------------- |
| 运营 | 2,283 ms | 双图 2283、单图 2138、修订 2229、重建 2233            | 8,883 ms，3.89 倍  | 4 / 44               | 2,397 ms，1.05 倍 |
| 场地 | 1,975 ms | 基线 1975、沿路 2070、对照 2029、修订 2011、重建 2069 | 10,154 ms，5.14 倍 | 5 / 50               | 2,148 ms，1.09 倍 |

这里累加各次写入输入到生成完整候选并读取证据的时间。每次都渲染整稿。未计前期探索、规划、跨阶段校验、读图、答题与最终发布。场地扣掉额外基线也要 4.14 倍。两个单次样本均超出 Studio 的 3 倍目标，尚无 12 题端到端中位数。复用只适用于原输入与已确认的判断保持不变的情况。

## 局部试稿与整稿对照

运行 `m34-RJmI9a/run1` 至 `run3` 用相同输入与既有选择各回放三轮。[记录](../tools/tests/fixtures/design-roadmap/wave-observations.json)保留每次调用时间、实际渲染页数和六题的候选摘要。每轮先跑整稿再跑局部，分别在新目录执行。流程时间为三个命令从启动到退出之和，包括证据检查和最后一次完整 Create。下表取三轮中位数。

| 题目     |    原流程 | 局部试稿 |  降幅 | 每轮渲染页数 | 完整 Create 次数 |
| -------- | --------: | -------: | ----: | ------------ | ---------------- |
| 六页运营 |  9.465 秒 | 5.425 秒 | 42.7% | 24 → 14      | 4 → 1            |
| 三页路线 | 10.495 秒 | 6.231 秒 | 40.6% | 15 → 13      | 5 → 1            |

运营首稿渲染 6 页，单图方案和修订各渲染第 4 页，重建再渲染 6 页。场地基线与两种讲法各渲染 3 页，只有修订能复用前两页。两题每轮共省 12 页。三轮逐版比较内容、patch、PPTX、各页 PNG，并将每份试稿的原生对象和字体记录与整稿结果逐项比较，未见差异。

时间收益同时来自少渲染和减少试稿阶段的 Create 调用。场地只省两页，改善主要来自后者。按各阶段累计耗时除以同轮 A 的单次生成时间再取中位数，运营为 2.07 倍，场地为 2.80 倍。这个口径不含命令启动和阶段间复核。两种计时都未计入模型策划、人工选稿和发布，固定顺序也可能受进程外缓存影响。仍需按 12 题端到端口径验收 Studio 预算。

### 复用边界

- 只在这两份静态、无外部素材的试稿中启用。先生成整稿原生操作，执行 dry-run、apply、inspect 与 vision-check。逐页比较来源、运行文件摘要、日期、分辨率、画布、声明字体、主题、页序、该页操作和实际对象。新增素材和未知操作会停止探索。字体安装环境变化应另开一轮。
- 全部页面变化时直接渲染整稿。局部用 xdoc 的 `pptx visual-audit --slides` 生成候选证据。Create 模式要求完整页面，因此局部审查保留原始范围，`gallery/` 仅拼齐可供选择的图片，复用页逐张核对摘要。局部试稿不产生 Create 交付绑定，不得用作盲评包的 A/B/C。
- 重建时重新生成全稿，使用标准 Create，并核对所选试稿的 PNG、字体、坐标和 PPTX。任何偏差都阻止生成成功的选稿记录。只有按新绑定完成审查后才能发布。

## 复跑试稿和反馈

在仓库根目录使用 Node 20+ 和已经核准的 xdoc。每次使用新目录，保留之前的结果。下例在同一工作目录准备两题。

```bash
mkdir -p .tmp
work=$(mktemp -d "$PWD/.tmp/design-XXXXXX")
export XDOC_TEST_BIN="$(command -v xdoc)" XDOC_FIELD_DATE=2026-12-26
"$XDOC_TEST_BIN" --version
node tools/design-study.mjs trials operations "$work/operations"
node tools/design-study.mjs trials route "$work/route"
```

要使用局部试稿，将上面两条 `trials` 换成 `explore`。后续 revise、rebuild、reuse 命令保持相同。使用 xdoc 可执行文件的绝对路径。在仓库根目录运行 `DESIGN_REPLAY_LIVE=1 node tools/run-tests.mjs workflows/design-trials.test.mjs` 可在新临时目录回放既有选择，逐页核对两条路径的原生对象、字体度量和渲染结果。该测试不负责判断或发布。

1. 打开各题的 `compare.html`。先看整组节奏，再打开原图按阅读尺寸检查，放大核对图例、站名、限定语和端点。展开字体栏。保留 `selection-template.json` 中的 `study`，另存为 `choice.json`。填写 `overview`、`reading`、`detail`、`tradeoff`、`hypothesis`、`change`。运营 `winner` 可选 `paired` 或 `single`，场地可选 `path` 或 `compare`。两稿都不合适就填 null 并说明 `gap`，运行 revise 后止步。
2. 运行下列 revise。当前[两种修订动作](../tools/lib/design-directions.mjs)分别为计算差值、澄清交接。`change` 记录意图，工具不会从自由文本生成任意修改。需要其他改动时先调整对应计划，另开一轮。
3. 打开 `feedback.html` 比较改前改后，对照 `repair.json` 的变化页。把 `confirmation-template.json` 另存为 `observed.json`，保留新的 `study`，填写 `observation`，在 `use` 中选 `original`、`revision` 或 `neither`。再运行 rebuild。选择 neither 会留下拒绝记录并停止。场地题把两条命令的 operations 均换成 route。

```bash
node tools/design-study.mjs revise operations "$work/operations" "$work/operations/choice.json"
# Inspect feedback.html and complete observed.json before continuing.
node tools/design-study.mjs rebuild operations "$work/operations" "$work/operations/observed.json"
```

`decision.json` 给出选择、成本与完整重建的摘要。可用以下命令在新目录复用已核对的试稿判断。若输入、计划、候选证据或运行条件漂移，重新试稿。

```bash
node tools/design-study.mjs reuse operations "$work/next" "$work/operations/observed.json" "$work/operations"
```

只有 `final/<方向>/` 的候选能进入[标准 Create 发布](../pptx-nova/references/create/create-runner.md)。按该目录 `study.json` 的参数复跑 finalize。先逐页查看新 PNG，在新的 `design_review.json` 顶层加入 `studyLockSha256`，值取 `decision.json` 的 `final.lock`。制作视觉审查时用本次候选和 manifest 的绝对路径。试稿或修订稿不可直接发布，重建后即使 PPTX 相同也须重新审查。

## 盲评如何执行

[12 题](../tools/tests/fixtures/design-roadmap/briefs.json)覆盖商业数据、技术机制、摄影或产品、纯文字，各 3 题。每题固定受众、材料、限制、页数和一道四选一主问题。已有任务的其他问题供定性复核。每类隔离一题，`bookings`、`cooling`、`lens`、`residency` 不参与调试。摄影题另核对[素材来源与摘要](../tools/tests/fixtures/design-roadmap/photos.json)。

两题都完成重建后可生成练习包。运营 A 为双图、B 为单图，场地 A 为冻结基线、B 为沿路稿。两题 C 取各自重建稿。本轮 C 分别为加差值的双图和澄清交接的对照稿。练习包核对 A/B 的页面文案，图表和图形所在的 `specimen` 未纳入文字比较。例如单图移除了重复的请求量图题，第 2 页仍保留该图。正式试验须逐项检查图内文字、事实和素材，必要时重做 B。练习结果不能计入正式门槛。

```bash
node tools/design-blind.mjs pilot "$work" "$work/readers"
```

正式轮要求每题三份不同的完整 Create 目录。按[推广条件](design-roadmap.md#4-第一阶段推广条件)先冻结方法，再生成全批。使用前文的绝对路径 `XDOC_TEST_BIN`、固定日期和新目录 `work`，将 `photo_dir` 指向存放两份原始照片 `earth.jpg` 和 `rise.jpg` 的目录。

```bash
node tools/design-freeze.mjs "$work/method.json"
node tools/design-wave.mjs "$work/candidates" "$photo_dir" --full \
  "$work/method.json" tools/tests/fixtures/design-roadmap/holdout-copy.json
# Review all candidates, then save the completed config-template.json as reviewed.json.
node tools/design-blind.mjs pack "$work/reviewed.json" "$work/formal"
# Collect the six downloaded JSON files in a separate directory.
node tools/design-blind.mjs score "$work/formal" "$work"/responses/*.json > "$work/results.json"
```

保留 `candidates/config-template.json` 中的 `method`、`inputs` 和各版路径。核实同题 A/B 图文、必需事实、素材范围、字体与实验条件后，再逐题将 `fixedCopyReviewed`、`factsReviewed`、`assetsReviewed`、`conditionsReviewed` 记为 true。打包会比对当前方法摘要、来源、原生回读、锁和批次。计分还会核对 `seal.json`、计分规则、主持人映射和六份页面的摘要。保留整个正式包及本轮工具版本，收卷不要求重新运行 xdoc。重打包产生新令牌，不能用新包收旧卷。

- 工具核对 Create 机器检查与文件绑定、逐页 PNG、页数、同题运行时、字段日期与声明字体。主持人另核对实际字体回退、素材范围、模型条件、每份稿件的质量和读者独立性。四个确认项仅记录主持人的判断。
- 由主持人保管 `coordinator.json`，其中含答案、映射和来源。给 6 位独立读者各一份不同的 `reader-*.html`，单独离线打开，使用相同设备条件，勿刷新或互相讨论。一次完成，下载答卷。中断或提前看过其他版本的读者需另行安排。工具能识别重复令牌，无法核实读者身份。
- 全部单稿题先做。每题每人只看到一版，A、B、C 各两人。图片解码后展示题目与图稿，计时至点击答案。再做 B 对 A、C 对 A，左右各出现三次。分别判断视觉吸引力和正式使用偏好，可平票，须写证据页码和理由。
- 每题至少 4 票才胜，无过半单列。B 的视觉胜题至少 8/12 且四类均有胜例。C 的整体偏好至少赢 8/12，答对率不低于 A，答对者中位时间严格缩短。无正确用时则无法通过。逐题保留负例和理由，按题材检查退化。两项结果分开报告，可靠性和端到端成本另验。

### 本轮测量边界

真人单稿阶段只记录四选一答案和用时。成对比较阶段才收集页码与理由，无法据此还原单读时能否认出主角、定位证据。若后续测这两项，应在单题停表后、展示另一稿前单独记录，并使用新批次。

归档记录了 Node、xdoc、制作方法和计分器摘要。回放不调用模型。原始 AI 评审的模型快照、调用成本及完整端到端成本未留存，不能据此验证跨版本稳定性或成本收益。历史批次保留原摘要。代码变更后重新制作须重新冻结，不能把新运行时生成的稿件并入旧批次。

## M3.4 首批六题

本轮用四类题材的六道开发题制作 18 份完整 Create 候选，共 48 页。运行 `m34-RJmI9a/w2`，其中退货题以修订轮 `w3` 为准。每份稿均无 vision 问题和视觉审查发现。已查看对照图、核对材料与文字，会议纪要的勾号实际使用 Noto Sans Math。盲评文件只包含实际 PNG，收件人无须安装这些字体。

| 题目    | A 与 B 保持文案，改变画面              | C 另作的叙事调整                                 |
| ------- | -------------------------------------- | ------------------------------------------------ |
| returns | 通栏图与侧栏说明                       | 先把退货量上升和退货率下降放在一起，再解释百分点 |
| route   | 方框顺序与绑定路径                     | 先看直连差异，末页追问责任                       |
| queue   | 上下排列与左右分栏                     | 开场明确第二次失败的去向                         |
| earth   | 固定左图与两页交替图位                 | 先看月面地平线，最后给出选片条件                 |
| library | 分栏与纵向排列                         | 把闭馆和还书例外写在一起                         |
| minutes | 封面与纪要的阅读顺序变化，页序保持一致 | 先限定批准范围，再列公开发布条件                 |

退货率初稿的柱图纵轴从 4.4 起，夸大了 6% 与 5% 的视觉差距。三版都改用折线，正文保留精确值。队列题分栏单独文本框触发了两处对齐提示，三版改用原生段落后重验。摄影题使用同一对已核验的 Apollo 照片，保留全幅和署名。

### 生成与收卷

在同一运行环境中，按[照片清单](../tools/tests/fixtures/design-roadmap/photos.json)准备 `earth.jpg` 与 `rise.jpg` 原始文件，令 `photo_dir` 指向所在目录。使用前文的 `work` 与运行环境。

```bash
node tools/design-wave.mjs "$work/wave" "$photo_dir"
# Review the rendered pages before completing reviewed.json.
node tools/design-blind.mjs wave "$work/wave/reviewed.json" "$work/readers-six"
node tools/design-blind.mjs score "$work/readers-six" "$work"/responses-six/*.json > "$work/six-results.json"
```

第一步生成 `config-template.json`，四项复核初始均为 false。逐题按前文规程复核，再另存为 `reviewed.json`。单题返工可向第一条命令追加题目 id，使用新目录并更新三版路径。打包前比对锁、完整内容、来源、实际 PNG 与图片文件，另核对 A/B 读回文字，允许中文换行与路径箭头的绘制方式不同。主持人还须核对图内数据、读序与语义。六份答卷只能用于本批分析，得分报告的 `full` 为 false，不能触发推广。

## M3.4 完整十二题

完整轮使用新的 12 题分配，不拼接练习票和首批票。运营 A/B 都保留两图，B 仅将第 4 页请求量改为折线。原生操作只有该图类型不同，图题、季度、单位、序列、末季强调和备注一致。C 在标题和备注中给出差值。早期单图留作开发反例。

台灯三稿都把 Luma 写入封面原生标题，单一文本段颜色为 `#143B38`。第二页使用两件可编辑自由曲线图形，检查共同底线和 18∶42 高度比例。尺寸标签为独立原生文字，供电条件保留。产品试稿只在 Cartesian 试验锁中增加一个受限字标色，默认套件的颜色表不变。该试稿禁止直接发布。

### 冻结与保留题

冻结文件记录生产脚本和评测工具摘要、题库、运行二进制、字段日期、分配与计分规则。四道保留题在冻结后填写[数据和文案](../tools/tests/fixtures/design-roadmap/holdout-copy.json)，A/B 共享一份输入。C 可重排论证。布局由冻结函数确定。题目在仓库公开，隔离范围为未参与开发试稿和选型调试，不能据此声称模型从未见过题面。每次修正均保留先前目录，禁止按偏好票回改保留题。

| 保留题    | 核查重点                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------- |
| bookings  | North 差额 8 万元、增幅 10%，South 差额 7 万元、增幅 14%。图题标明金额差额换算为元，Budget 是零差额参照 |
| cooling   | 超过 30 °C 才启动，低于 24 °C 才停止，两个边界均保持原状态                                              |
| lens      | 原生 Orin 字标 `#17365D`，Pro 比 Lite 多 140 g，保留防滴限制                                            |
| residency | 6 月 1 日作品集截止，仅入围者可至 6 月 8 日交推荐材料，7 月公布结果                                     |

订单题保留失败记录。首轮 B 第 2 页文字对比度无法确认，差额柱图的纵轴从 6.4 起。第二次预检加入零差额参照后，A 正文三行超高，B/C 图表仍有未确认的对比度。第三次将 A/B 正文改为两行，图中差额由万元等值换算为元，明示参照含义。三版重新通过检查。未修改冻结的版面、问题、答案或门槛。此题应单独报告返工成本。

### 正式轮发放记录

运行 `m34-full-Z1kkeR` 以 Node 24.23.0、xdoc 0.50.0 (62108557)、字段日期 2026-12-26 冻结方法。[正式轮摘要](../tools/tests/fixtures/design-roadmap/formal-observations.json)记录方法、批次、来源、A/B 共同文案和各版 PPTX 的摘要。首轮 `formal-01` 在订单题中止，`check2-bookings`、`check3-bookings` 保留两次后续预检。仅使用 `formal-02` 整批重建结果打包。

- 36 份候选均通过 Create 机器检查，108 页 PNG 与先前逐题复核版本一致。运营和订单有 Inter 字符回退，台灯、镜头和纪要有 Playfair Display 字符回退。评审使用本轮固定 PNG，没有验证其他设备上的 PowerPoint 字体表现。候选仍需另行完成交付审查。
- 六份 HTML 的题序、选项、图像摘要和左右位置均与主持人记录一致。使用 Chrome 模拟走完一份 36 轮页面，验证图片放大、漏填拦截和答卷生成。独立目录中的模拟答卷用于检查计分、缺票与重复令牌拒收，未进入正式收卷目录。
- 交接时实收 **0/6**。主持人解压本地 `reader-packets.zip`，每人只发一份不同的 HTML。保留原 `pack/`，将六份下载文件放入同级 `responses/`，按[盲评规程](#盲评如何执行)计分，将命令中的 `$work/formal` 换为 `$work/pack`。本轮未向外发送材料，也未据此调整默认流程。
