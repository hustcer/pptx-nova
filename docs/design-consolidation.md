# DeckKit 收敛记录

2026-12-26 · [M3.9](design-roadmap.md#m39--deckkit-收敛与差异化治理) · 基线 `8ac5b271` · 本地运行 `m39-O5iv4d`

## 移除决定与迁移

2026-12-26，维护者分两批指定移除 2 套 candidate 和 2 套 production。相对基线，套件从 30 套减至 **26 套**，累计移除 37 个页型和 70 个显式布局。其余套件的版本和翻新路径不变。决定来自维护者对目录的取舍，首轮实验没有证明以下替代方案完全等价。

| 移除 ID 与最后支持版本   | 建议迁移方向                                                                                                                                                     | 必须重新处理的内容                                                                                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editorial-forest` 0.3.0 | 运营表格及流程可参考 [Warm Clay](../pptx-nova/assets/deckkits/warm-clay/intent.md)                                                                               | 原 `forestMatrixSlide` 的 `focusColumn` 没有等价开关。改用 `clayStatusSlide` 时重组行、状态和表注。改用 `clayProcessSlide` 需另有指标。深绿专题和分栏责任页要重排。       |
| `cream-poster` 0.1.0     | 活动案例可参考 [Citron Press](../pptx-nova/assets/deckkits/citron-press/intent.md)，生产海报可评估 [Broadside](../pptx-nova/assets/deckkits/broadside/intent.md) | `posterTimelineSlide` 的 `nodes` 与 `takeaway` 不能直接传给 `citronTimelineSlide`，需重组为 `waves` 并补齐节奏说明及来源。剪纸封面、截止清单与双模式收尾需重新设计。      |
| `violet-momentum` 0.3.0  | 经营复盘参考 [Sky Compass](../pptx-nova/assets/deckkits/sky-compass/intent.md)，项目进度参考 [Amber Ledger](../pptx-nova/assets/deckkits/amber-ledger/intent.md) | 原 `violetTrendSlide` 的前后分段和事件不一定代表实绩与计划，只有语义一致时才使用 `skyTrendSlide` 的预测边界。评级页和事件标注须重排。                                     |
| `black-gold` 0.2.0       | 机构研究参考 [Clear Value](../pptx-nova/assets/deckkits/clear-value/intent.md)，排名参考 [Sky Compass](../pptx-nova/assets/deckkits/sky-compass/intent.md)       | 将 `ledgerMatrixSlide` 的表头和行按 `valueMatrixSlide` 的列定义重组，另核对合计、单位和来源。独立占比条、双单位图和黑金强调需单独重建，排名页须重新确认原生图表编辑要求。 |

已有 PPTX 可继续作为文件使用。旧输入需要显式选择新套件并按其 Schema 重编，再做布局和实机验收。仅修改 ID 无法迁移。需要原样重建时可在独立工作区使用对应移除前的提交。前两套用 `8ac5b271`，后两套用 `681bf1d0`。发布包不保留别名、旧实现或自动替换。四套专属样例、基准和测试已移除，旧请求只在本地验证。

## 首轮比较

以下记录保留原始实验条件。涉及已移除套件的观察只用于解释迁移损失。

| 顺序 | 直接对照                                 | 建议                        | 如果只保留一套，必须先解决什么                                                                                                                  |
| ---- | ---------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | sky-compass 0.3.0 × blue-research 0.2.1  | 只共享算法，已试做          | 这对最容易混淆。若优先统一经营复盘入口，首选 Sky。还需证明它能保留 Blue 的逐项解释、分层矩阵和研究结尾。反向替换会失去 Sky 的口径附录和责任表。 |
| 2    | sky-compass 0.3.0 × amber-ledger 0.3.0   | 保留独立                    | 常规运营先看 Sky。若必须在同一页逐行核对实际与目标，Amber 的差异桥下有原生表格。只留 Sky 就要多翻一页或开发布局。                               |
| 3    | blue-research 0.2.1 × clear-impact 0.2.0 | 保留独立                    | 解释驱动先看 Blue。Clear 的首页先给结论和指标，末页逐行审批。若改用 Blue 的发现页，须恢复审批所需的字段和扫读顺序。                             |
| 4    | warm-clay 0.3.0 × editorial-forest 0.3.0 | 保留 Warm Clay，移除 Forest | Forest 的整列聚焦和分栏收尾不随迁移保留。                                                                                                       |

**如何减少当下的选择负担**　同一需求优先展示一套能完成任务的方案，第二套应解释具体增量，例如“还能在差异桥下对账”。这条建议交给 M4.3 复测。本轮没有改变默认排序，也没有测量用户选型耗时。若后续直接对照能排除上述反例，逐组提交唯一保留项及损失清单，经确认后彻底移除其他 ID，不留重定向或隐形实现。

## 可复跑的能力清单

从仓库根运行，`XDOC_TEST_BIN` 指向待核验的公开可执行文件。清单输出到本地新目录，包含运行时版本，可与 [展示稿](../pptx-nova/assets/examples/deckkits/README.md) 及 [目录](../pptx-nova/assets/deckkits/catalog.json) 交叉核对。

```sh
mkdir -p .tmp
run=$(mktemp -d .tmp/deckkit-inventory-XXXXXX)
node tools/deckkit-inventory.mjs > "$run/inventory.json"
XDOC_TEST_BIN="$(command -v xdoc)" XDOC_FIELD_DATE=2026-12-26 node tools/run-tests.mjs deckkits/bridge.test.mjs deckkits/consolidation.test.mjs
```

- **合同声明**　26 套，3 default、23 production、0 candidate。270 个页型、512 个显式布局，排除 auto。由 `byRole` 找到 ID 和页型，再查 `catalog[].types` 中的布局、必填槽、素材、图标和容量。限制保留 Schema 路径，须连同条件分支解读。真实装载仍走布局解析。来源含入口、设计、意图和布局文件的摘要，路径相对 `pptx-nova/assets/deckkits/`。
- **实机观察**　按清单校验 PPTX 和内容文件摘要，再由 xdoc inspect 逐页回读。展示稿 279 页覆盖 263 个页型，有 118 页显式请求布局。观察到 59 个原生图表、38 个原生表格、85 个连接符、118 个图片对象。图标也可能是图片。文本框、形状与自由形状能按对象定位，不能由此推断有内嵌数据表或可以自动换图。按 `observed[].page` 回查，`requestedLayout` 只表示输入。
- **补充覆盖**　展示稿以外另用各套 `examples/` 下的既有输入，draft 构建、dry-run、apply、inspect。Cartesian 的 `native-exhibits-content.json` 第 3–5、7–8 页覆盖 exhibit、analytical、comparison、scene、formula，原生图表分别为 0、1、2、1、0。Warm Clay 与 Teal Journal 的 `narrative-content.json` 第 2–5 页和第 1–4 页分别覆盖两个 narrative 页型。合计 270 个页型均见过实际对象。补充样例单列，不写入展示稿观察值。
- **编辑边界**　有素材槽声明的 14 个页型中包含只画占位框的布局，须看具体槽的 `acceptsAsset`。原生翻新声明中 mckinsey-blue 为 native，cartesian 为 explicit-only，consulting-dark、swiss-grid、broadside、long-table、biennale-yellow 为 manual-fallback。其余 19 套没有该项独立声明。空值和空观察表示缺少相应证据。没有逐一验证 512 个布局的全部容量、品牌、长文案和真实照片。

## 近邻与反例

下表按验证优先级排列。每行第一个 ID 是待查对象，页码指该套**展示稿**。近邻用于安排直接对照，视觉与任务重合不具传递性。共享列是待验证的代码复用方向，只有 Sky 与 Blue 的差异桥已实施。按 ID 定位 [各套目录](../pptx-nova/assets/deckkits/) 的 `layouts.mjs`、`intent.md` 及 `design.json`，按页码查 `assets/examples/deckkits/<id>/content.json` 的 type。

| 套件及页码            | 优先近邻                                    | 相似视觉与共同任务       | 可检查的共享实现         | 可能不能替代的场景                        |
| --------------------- | ------------------------------------------- | ------------------------ | ------------------------ | ----------------------------------------- |
| sky-compass 9–12      | blue-research、amber-ledger                 | 白底旁注与趋势归因       | 差异桥累计、计划边界     | 趋势后查口径再签责任表                    |
| blue-research 3–6     | sky-compass、clear-impact、clear-value      | 浅底图表与证据栏         | 差异桥累计、矩阵分档     | 逐驱动解释后回看分层证据                  |
| amber-ledger 4–5      | sky-compass、warm-clay                      | 编辑式趋势与经营对账     | 合计校验、表列宽         | 差异桥与原生对账表同页                    |
| clear-impact 1、10–12 | blue-research、clear-value                  | 机构报告、绿白证据与审批 | 变化量校验、行动字段     | 首页指标条与逐项审批连续阅读              |
| warm-clay 5–7         | teal-journal、amber-ledger                  | 暖纸衬线与指标复盘       | 状态字段、步骤分配       | 保留指标的同时读流程与异常                |
| pink-script 1、5–9    | carbon-zine                                 | 深底刊物与系列回顾       | 图表标注、素材校验       | 双段悬挂标题、结尾指定二维码              |
| midnight-pulse 2–5    | sky-compass、green-slate                    | 深底指标与诊断           | 占比和偏差核算           | 双环总览后进入审计表                      |
| clear-value 3–7       | clear-impact、blue-research、ivory-yearbook | 白底年报与多组证据       | 图表与表格同源检查       | 第 5 页同屏查看原生图和表                 |
| mckinsey-blue 3–8     | blue-research、sky-compass                  | 蓝白咨询与行动拆解       | 驱动排序、路线阶段       | 从业务画像到支柱举措，另有原生翻新路径    |
| green-slate 3–7       | consulting-dark、midnight-pulse             | 深底咨询与战略评估       | 区间、矩阵校验           | 从区间证据到双矩阵和路线图                |
| consulting-dark 4–10  | green-slate、mckinsey-blue                  | 咨询路演与竞争论证       | 对标数据、阶段顺序       | 产品、受众和平台流程先于对标              |
| long-table 3–7        | biennale-yellow、teal-journal               | 暖纸节目单与日历         | 日期和场次表             | 从招牌项目转入菜单明细                    |
| biennale-yellow 3–8   | long-table、citron-press                    | 平面活动刊物与日程       | 日历列与日期、原生图数据 | 节目、数据证据和日历共同交付              |
| teal-journal 3–7      | warm-clay、aqua-civic                       | 暖纸纪实与受众旅程       | 分段和日历容量           | 日历后追踪旅程并拆解局部                  |
| monochrome 9–15       | swiss-grid                                  | 单色编辑与层级讲解       | 层级遍历、分栏           | 多种流程连续过渡到层级图                  |
| paper-scholar 2–7     | teal-journal、blue-research                 | 纸面研究与结果解释       | 分组表、证据标签         | 从方法、发现到机制与案例                  |
| editorial-photo 3–13  | aqua-civic、stone-folio                     | 大图叙事与现场记录       | 裁切、图注和素材绑定     | 图片故事、双图与多格画面连续切换          |
| aqua-civic 2–7        | editorial-photo、teal-journal               | 画框式纪实与项目回顾     | 照片槽、阶段顺序         | 现场、成果表和参与旅程连读                |
| stone-folio 4–8       | editorial-photo、carbon-zine                | 杂志跨页与专题复盘       | 构成校验、审核表         | 多个原生图后接成对画面和审计              |
| carbon-zine 4–10      | pink-script、stone-folio                    | 深色图刊与数据报道       | 漏斗阶段、构成校验       | 满版和拼版后转入漏斗及台账                |
| citron-press 5–11     | biennale-yellow                             | 高彩活动刊物与案例       | 案例、台账字段           | 多人声音与活动手册编排                    |
| ivory-yearbook 3–8    | copper-memo、clear-value                    | 米色年报与风险评估       | 风险字段、排名           | 年度增长、排名和缺口后再给展望            |
| copper-memo 6–12      | ivory-yearbook、amber-ledger                | 暖纸投资审阅与归因       | 对标表、驱动核算         | 估值、档案与投委会审批。第 6 页有原生图表 |
| cartesian 3–9         | monochrome、paper-scholar                   | 暖白留白与概念讲解       | 图表比例、图像槽         | 另有公式、双图和场景展项及显式翻新        |
| swiss-grid 7–14       | broadside、monochrome                       | 强网格排版与设计讲授     | 栏宽、基线               | 字样、网格种类和系统示范                  |
| broadside 10–15       | swiss-grid                                  | 海报字级与观点动员       | 占比、路径几何           | 条形、环图与循环图服务同一论证            |

## 两题与一次改稿

[固定输入](../tools/tests/helpers/deckkit-comparison.mjs) 与 [回归断言](../tools/tests/deckkits/consolidation.test.mjs) 现覆盖两对套件和 Warm Clay 的独立改稿。移除前共比较三对六套。首轮本地 `rounds/` 保留失败记录，定稿在 `proof/<id>/{orders,visits,edit}/`。每份四页，18 份共 72 页。另用同一批作品直接交叉对照 Sky 和 Blue，不计作新样本。每套独立构建，未跨套缓存。

**固定问题**　运营团队要看出 4 月低点 76、最大负项及其数值、调整后的计划、首位负责人和日期。订单题首因为 Supply −10，换成博物馆题为 Closures −10。第一项行动分别是 Restock 和 Reopen halls，均由 Lee 在 6 月 1 日负责。第 3 页为独立假设情景，与第 2 页历史序列及 6 月预期分开。将 Schools 从 +4 改成 −4，100 − 10 − 6 + 4 = 88 随之变成 80。表格按同一规则更新该行状态。

**适配边界**　固定英语标题、关键数值、行动和相应页数，无外部照片与品牌。各套辅助文案、图标和必填槽不同。前两组的趋势展示五个月和六月计划，暖色组共同展示前四个月，只比较这段趋势。首轮 Forest 的封面署名溢出，改为期间，低点结论留在趋势页。另补足短旁注，未缩小字号。该实验足以核对任务和局部编辑，不能视为全文逐字一致的独立审美盲评，未验证研究分组口径或机制讲解的全面替代性。

| 对照页   | 原色及弱化配色后仍可见的差异                                                                                    | 事实与改稿结果                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 经营 2–4 | Sky 空心计划柱、右侧说明和页底判断。Amber 用折线，桥下直接列实际与目标。                                        | 趋势均为原生图表，决策均有原生表格。桥由形状和标签组成，Amber 另有原生表格。改数各有 6 个形状变动。    |
| 研究 1–4 | Blue 用侧栏逐项解释，结尾按发现分块。Clear 首页直接给指标，差异用分离的悬浮短柱，收尾按行列出行动。             | 两套均有原生趋势图。只有 Blue 的这版图区明确区分预测柱，Clear 靠类别文字。改数分别有 7、5 个形状变动。 |
| 编辑 1–4 | Warm Clay 的浅色封面有指标和图位，末页指标旁横排步骤。Forest 以大标题开场，表内突出变化列，末页按卡片分配责任。 | 两套均有原生图表和表格。diff 各报告 1 个形状变动，仍要核对表格单元和算式。通用表没有桥的合计约束。     |
| 跨组 3–4 | 白底蓝柱最接近。Sky 把主因和适用范围作为两条判断，Blue 给每项单独分配解释与相对量条。                           | 同一计算可落在两种几何结构。审批表与发现清单的字段和读法不同。                                         |

六套第 3 页的 inspect 标签均出现新算式。另从 fontFacts 读到四套桥的独立标签 −4、80，另两套表格第三行的数值和状态从 4、Ready 更新为 −4、Review。改数前后第 1、2、4 页的对象回读和 PNG 逐页相同。xdoc diff 各报告一页变化，仍含 2–6 个未支持区域，不能据形状计数推断全部编辑范围。四套带差异桥的输入把终点错留在 88 都被拒绝。两套表格的算式是作者提供的文字，要另外对账。上述结果基于作品核查，未测独立读者正确率或喜好。

## 新增准入回测

[作者入口](../deckkit-maker/SKILL.md) 和 [可复用记录](../deckkit-maker/references/reuse-and-editing.md#独立套件准入) 使用同一组判据。以下为手工规则回测，第三例是假设提案，没有独立成稿。按路线图的七项顺序试评，数字只用于检查 75 分线的误判风险。

| 提案                                   | 构图 / 信息 / 身份 / 叙事 / 场景 / 编辑 / 复用 | 分数 | 规则判定                                                             |
| -------------------------------------- | ---------------------------------------------- | ---- | -------------------------------------------------------------------- |
| 全稿换紫色，其他不变                   | 0 / 0 / 8 / 0 / 0 / 0 / 0                      | 8    | 主题或品牌配置                                                       |
| 只增加桥下对账表                       | 12 / 12 / 0 / 0 / 5 / 6 / 4                    | 39   | 先复用 Amber，仍有缺口再扩布局                                       |
| 多章节反复独立判断、揭示对照、回看误差 | 18 / 18 / 3 / 15 / 9 / 6 / 5                   | 74   | 若三个近邻不足且两题与改稿均证实增量，可进入独立评审。当前停在探索稿 |

硬切 75 会把视觉身份克制但阅读方式变化显著的假设案挡在评审之外。两项反例未触发误收，样本不足以估计误判率。**建议不设分数硬门槛**，以能否用更小改动满足任务及跨题作品证据为准。新增评审与 readiness 分开。

## 试点、回归和交接

以下试点数据来自移除前的首轮实验。

- **运行绑定**　macOS、Node 24.23.0、xdoc 0.50.0 (826f2aa8)、`XDOC_FIELD_DATE=2026-12-26`。二进制 SHA-256 为 `3a400195aa2191dee7e9a726075a8898b9609c0733edc8c1c24c17ee64fca6d7`，probe 的 schema SHA-256 为 `005fc087e07faa5e014257f93daf4caf121e367a16d26eb3a4432e74b0fa89e1`。字体按各套合同锁定，同轮同机，实际字体见各次 manifest。
- **计算试点**　[公共函数](../pptx-nova/assets/deckkits/shared/bridge.mjs) 将两处合计核算与累计区间计算减至一处，无按套件 ID 分支。各套保留坐标范围、比例、零线、标注、连线和解释。[数值回归](../tools/tests/deckkits/bridge.test.mjs) 覆盖正负、跨零、零步、浮点容差、求和顺序与错误终点，另查出图指令中的柱高和基线。没有改变核心图元、接口、设计合同或容量。
- **改前改后**　`pre/` 与 `post/` 的两份完整 golden 共 22 页，`proof/` 与 `after/` 的六份试稿共 24 页。各对 patch 和 PPTX 字节相同，inspect 的 slides 及逐页 PNG 相同。Sky 整稿 SHA-256 为 `6f69b311c0dcaba7f8d1836832a006fb6ed96472b5bb6324adc4864e62472ef8`，Blue 为 `489669e1d1251b4a4c1e4ce913adedf96f467c6ca6c536154f2ae46078282c81`。回退只需恢复两处布局中原有的计算，撤回共享函数和相应测试，无内容迁移。
- **发布边界**　两套投影检查、全量 benchmark、同目录 required-live delivery readiness 通过，vision 高中低均为 0。运行目录为 `.tmp/deckkit-<id>-m39-O5iv4d/benchmark/01`。另跑标准 Create，Blue 整稿机器检查通过，Sky 整稿第 1、3、4、5、6、9 页改前改后均有对比度未核实项。四驱动含零值的密集稿两套均未报视觉问题。中英混排时 Blue 第 3 页“闭馆”“其他”两个标签对比度待查。Warm Clay 三稿均有第 3 页页码对比度待查及第 4 页三个步骤标题低级别均衡提示。Forest 只跑开发构建与实机审查。已看页面总览及改数局部，没有授予逐页人工批准或变更交付等级。
- **兼容回放**　30 个 ID 分别用套件示例及展示稿内容显式构建，均产出预期页数。这两批存在重复。Pink Script 缺二维码清单时明确失败，使用展示稿自带的 `assets_manifest.json` 通过。smoke 与 strict public audit 通过。含 xdoc 的统一回归 1,608 通过、13 条条件跳过、0 失败。新增的 7 项均通过，实机复跑标识 `deckkit-comparison-8NajP4`。品牌与翻新只覆盖已有合同和路由回归，未对所有品牌逐份翻新。
- **M4 查询**　沿用 [固定中文输入](design-roadmap.md#为什么在-m4-前做)，宽泛 brief 仍为 Paper Scholar、Sky Compass、Teal Journal 同分 440，显式场景 Sky 520。以本次四页任务筛选，优先复测 Sky 和 Amber，要求逐驱动解释时另查 Blue，要求整行责任时另查 Clear Impact。若附加“桥下同页原生对账表”，本轮仅 Amber 提供直接证据。查不到证据时应回到合同试装，不能反推其他套件都不支持。

**移除复核**　运行 `m39-remove-uHETnf`。清点剩余目录与展示稿，实机回读 297 页。两个旧 ID 和 21 个旧页型的显式请求均失败，未生成替代稿。Warm Clay 与 Citron Press 的展示稿复现检查通过。

**提交前复核**　运行 `m39-review-pZXvP6`。按独立证据页合同补齐 Biennale Yellow 的 `evidence` 索引，当时的 286 个页型均可按角色查找。修正构建失败时管道错误输出被截断的问题，临时回放旧稿确认逐页诊断完整。Sky Compass 与 Blue Research 的全量 benchmark 和 required-live delivery readiness 通过，两份 golden 的 PPTX 摘要与重构前一致。首轮视觉待查项仍保留。

**第二批移除复核**　运行 `m39-retire-5y0Ppw`。清除两个生产套件、16 个页型和 28 个显式布局。旧 ID 和全部 16 个旧页型均被构建入口拒绝，未生成替代稿。升级前，剩余 26 套的目录条目、展示稿记录和基准条目与 `681bf1d0` 逐项一致。保留 Clear Impact 仍使用的单焦点规则。

## 交接复核

2026-12-26，运行 `m41-aAFHqK`。本轮用 Node 24.23.0、xdoc 0.50.0 (826f2aa8)，字段日期 2026-12-26。原图复核沿用首轮 (826f2aa8) 的证据，两次构建分开记录。

- **兼容性**　相对 `8ac5b271`，保留的 26 套布局合同逐项相同。重新盘点 270 个页型、512 个显式布局，回读 279 页展示稿。按 ID 分别构建套件示例与展示稿输入，每组 279 页、118 页显式指定布局。两组有重复，Pink Script 使用展示稿的二维码清单。唯一改过内容的保留套件 Citron Press 另回放两份旧输入，均可构建。逐项核对翻新配置并显式回放 7 条计划，McKinsey Blue 与 Cartesian 走原生换肤，其余 5 套保持手工回退。选择、差异桥、同题比较、设计合同与翻新计划及执行共 40 项测试通过。未穷举全部布局组合或第三方品牌稿。
- **移除**　四个旧 ID 分别用原稿请求均明确失败，37 个旧页型已退出目录，发布脚本、套件和展示稿中未发现旧 ID。旧项目按[移除决定与迁移](#移除决定与迁移)回退或逐页核对。
- **原图复核**　检查 `m39-O5iv4d` 的 Sky golden 第 1、3、4、5、6、9 页、Blue 混排第 3 页及 Warm Clay 三稿第 3、4 页。Sky 第 3 页浅蓝底首条说明、Blue 的“闭馆”“其他”和 Warm Clay 的页码在原尺寸局部均可辨认。Warm Clay 三个步骤标题沿同一横线排列，与编号、责任人及日期分离。Sky 其余五页无法完整隔离 PDF 文字，页面总览未见明显遮挡。保留对比度未核实和均衡提示，交接不改变原稿的发布门禁。

## 生产验收

2026-12-26，维护者确认将 Monochrome、Editorial Photo、Aqua Civic、Stone Folio、Carbon Zine、Citron Press、Ivory Yearbook、Copper Memo 从 candidate 提升到 production。默认套件仍为原有 3 套。此次变更扩大了交付选型范围，未增加翻新映射。

沿用第二批运行标识，固定 xdoc 0.50.0（826f2aa8）与字段日期 2026-12-26。8 套共 9 份 golden，含 Editorial Photo 无图和占位两种模式。逐页检查 111 张 PNG，标准 Create 与基准生成的 PPTX 逐份字节一致。修正 Citron Press 标签与 Editorial Photo 图位说明的底色，补全后者的选型字体与配色。8 套 required-live delivery 检查均通过，高、中风险及人工硬缺陷均为 0。

以下为本轮样稿的复核结论，保留检测提示。实际交付仍需检查新内容和字体。

- Monochrome 第 4 页两处对齐提示来自独立的左栏条目与右栏图注。11 页的 PDF 文字无法完全隔离，已在渲染图上检查可读性，细字标题换字体或投影时仍需复核。
- Editorial Photo 占位稿第 4 页，图位与圆形衬底叠放，比例说明完整可见。替换照片后须另查裁切。
- Copper Memo 第 4、8 页的 6 处对齐提示来自分图图注、情景点标签与独立指标栏。各自对应的图表和数值清晰，未发生遮挡。

另取每套示例的一处长标题做中英混排试装。Copper Memo 和 Ivory Yearbook 的单行标题超出容量时，校验在渲染前拒绝输入。压缩标题后，8 个改动页均可读，Monochrome 和 Copper Memo 仍需上述视觉复核。此项只覆盖标题，未穷举所有布局和密度。

26 套共 40 个索引基准通过，270 个注册页型与能力清单一致。8 套展示稿均通过重建比对。含 xdoc 的统一回归 1,547 通过、13 项条件跳过、0 失败，smoke 与严格公开审计通过。
