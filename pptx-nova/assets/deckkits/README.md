# DeckKits

经过验证矩阵通过后冻结的 DeckKit，用于 pptx-nova 的“DeckKit 模式”二次创作快路径。

套件版本、readiness、选型条件和验证记录以 `catalog.json` 为准。自动选型按用途、语言、
内容密度、页型覆盖范围和匹配度选择。

Teal Journal 1.4.0 为 default，可参与默认及自动交付选择：九类页面职责、十八种构图，以暖纸底、河蓝结构、
珊瑚强调、开放表格与时间派生路径表达编辑式手册。支持中文、英文及混排；图表和表格原生可编辑，
封面默认使用原生插画，设置 `meta.photoMode: "placeholder"` 可切换为可编辑图位，未注册清单图片输入。容量、同步边界与验收范围见
[使用说明](teal-journal/intent.md)。

Pink Script 1.0.0 为 production，可参与自动交付选择：九类页面职责、十八种构图，以暖黑、玫红、正体衬线、
巨大数字与开放细线表达夜间编辑叙事。支持中文、英文及混排，原生折线和矩阵可编辑；透明二维码
通过资产槽绑定。容量、字体、同步边界及机器/视觉/原生验收范围见
[使用说明](pink-script/intent.md)。

Paper Scholar 1.2.0 为 default，可参与默认及自动交付选择：八类研究课件职责、十六种构图，保留暖纸底、
橄榄绿／珊瑚层级、拱形等高线、十点比例图、半衰期机制图和开放分组表。支持中文、英文及
混排；文字、形状、柱图和表格原生可编辑，案例照片默认使用形状外壳。容量、字体、同步边界
及逐页／PowerPoint 验收范围见 [使用说明](paper-scholar/intent.md)。

## 目录结构

```text
assets/deckkits/
├── README.md
├── catalog.json                   # 所有路径相对本目录
├── validate-content.mjs            # content 校验 CLI
├── shared/                        # 共用运行时、校验和注册调度
│   ├── core-primitives.kit.mjs     # 几何安全与 op 生成
│   ├── icon-assets.kit.mjs         # 固定 Tabler bundle 的图片 helper
│   ├── deckkit-paths.mjs           # 与 cwd 无关的资源路径
│   ├── design-contract.mjs         # 合同断言与对象/数值回读
│   ├── design-family-registry.mjs  # 套件视觉族注册
│   ├── design-text.mjs             # 通用文字换行
│   ├── text-layout.mjs             # 跨套件文字容量计划
│   ├── evidence-components.mjs     # 原生数据证据组件
│   ├── native-evidence-plan.mjs    # 共用证据计划执行
│   ├── animation-corpus.mjs        # 动画语料检查
│   └── validate-deckkit.mjs        # 统一内容/语义校验
├── schemas/                       # 仅放公共 schema
│   ├── content.schema.json
│   └── design.schema.json
├── cartesian/                     # 每个套件采用同一组织方式
│   ├── cartesian.kit.mjs           # 对外薄入口
│   ├── design.json                # 设计合同事实源
│   ├── intent.md                  # 设计判断与编辑边界
│   ├── components.mjs             # 套件组件执行（需要时提供）
│   ├── layouts.mjs                # 构图选择与逐实例容量
│   ├── registry.mjs               # 视觉族注册（需要时提供）
│   ├── exhibit.mjs                # 额外套件模块（需要时提供）
│   ├── schemas/                   # 本套件各页型 schema
│   └── examples/
│       ├── content.json           # 主示例
│       ├── build.mjs              # 开发/benchmark 构建胶水
│       └── animation-content.json # 命名明确的补充示例
├── consulting-dark/
├── mckinsey-blue/
└── ...                            # 其他 catalog 注册套件
```

目录约定：

- 套件入口固定为 `<id>/<id>.kit.mjs`，设计合同固定为 `<id>/design.json`。
  套件内模块使用 `components.mjs`、`layouts.mjs`、`registry.mjs` 等职责名称，不再重复套件前缀。
- 每个套件的页型 schema 和开发示例分别归入 `<id>/schemas/` 与 `<id>/examples/`。
  `examples/build.mjs` 不传参数时读取同目录的 `content.json`，可从任意工作目录运行。
  catalog 的 `path`、`designContract`、`examples` 路径均相对 `assets/deckkits/`；
  benchmark index 的路径相对 `benchmarks/visual/`。
- 共用 helper 放在 `shared/`，套件不能直接导入另一个套件的实现。
  `shared/design-family-registry.mjs` 和统一合同/校验模块负责注册调度，可以导入各套件公开的注册或解析接口。
- 用户可见的 PPTX showcase 继续位于 `assets/examples/deckkits/<id>/`；
  视觉回归 fixture、基线与验收记录继续位于 `benchmarks/visual/cases/<id>/`。
- 根目录只保留 README、catalog 和校验 CLI。`node tools/pptx-nova-audit-public.mjs --strict`
  同时检查目录归属、标准模块名、catalog 路径、schema/示例存在性和套件间直接依赖。
  新增 DeckKit 时也须通过 `node --test tools/tests/maintenance/deckkit-layout.test.mjs`。

Biennale Yellow 2.0 保留九个页型名称，全部经注册合同执行；数据页改用数值、单位、来源，
不再分发旧固定页型渲染器。字段迁移与构图说明见 [intent.md](biennale-yellow/intent.md)。

Monochrome 0.3.0 提供十二类职责、二十六个注册构图；十六页完整示例保留原始 HTML 的全部
页面语法。奶油纸、轻量标题、等宽结构文字、细规则线与开放式构图通过合同执行，支持中英混排。
原生柱图/环图要求原值、单位与来源；图壳仅为可编辑占位，独立图例需重新生成以同步手改数据。
当前为 candidate，须显式选择；容量、字体与验证边界见 [设计与迁移说明](monochrome/intent.md)。

Cartesian 2.2 保留十个编辑式页型，另提供五个原生展示页型，共二十八个注册布局，
全部经注册组件计划执行。编辑式图表必须提供单位、来源；展示页须提供来源，并在说明中标明适用的单位。
图片槽位和原生段落动画 target 保留。旧页型生成器及旧版 showcase 已替换，
不提供双执行路径。见 [设计与迁移说明](cartesian/intent.md)。

Broadside 2.2 保留十六类职责，提供二十八个注册构图；黑橙色域、超重标题、斜线列表、
衰减文字与闭环结构经合同执行。柱图、横条图和环图保留原生数据对象，要求数值、单位、
来源和系列名；独立环图图例需从 content 重新生成以同步手工数据编辑。
字体采用相近的常用替代，默认图壳为占位形状。见 [设计与迁移说明](broadside/intent.md)。
普通英文标题默认 sentence case；封面、章节和短宣言可有意采用全小写。专名、缩写与用户指定
写法保留，渲染器不自动转换大小写；换行也不重新大写。

Long Table 2.0 保留八个页型入口，十五个注册布局支持封面、信札、索引、特写、节目单、引文、
日程与收束。奶油纸底、锈红单墨、重标题、衬线正文、徽章与胶囊由合同约束；原生日程表格逐格回读。
Arial Black / Georgia 和正体 Arial Unicode MS 为明确替代字体，不随套件打包。
手工调整表格行高或列宽不会同步独立状态轮廓，须从 content 重新生成；不提供图表或图片输入。
见 [设计与迁移说明](long-table/intent.md)。

Swiss Grid 2.0 保留十五个页型入口，以二十四个注册布局表达非对称排版、开放名录、字体样张、
网格示意、时间线与原生表格。封面/收束不显示灰色施工网格；原稿图标、字重差异和列末注释已补齐。
计量示意的几何与标注来自同一数值模型，手工编辑后须重新生成才能同步；Tabler SVG 是矢量图片。
Helvetica / Arial Black / Arial Unicode MS 是不嵌入的替代字体。见 [设计与迁移说明](swiss-grid/intent.md)。

McKinsey Blue 2.0 保留八个页型入口，十六个注册布局覆盖观点标题、直接数值、面积优先矩阵、
渐进蓝色支柱、五项排序与四阶段路线。补回原稿图标、责任/成本明细和治理栏；图表与表格为原生对象，
cohort 宽度和圆面积来自数值。Arial / Arial Unicode MS 不嵌入；SVG 图标的路径节点不承诺原生编辑。
手工改图表、派生形状或旁注不会自动同步，须从 content 重新生成。较长内容应改用合法变体、重组或拆页。
见 [设计与迁移说明](mckinsey-blue/intent.md)。

Clear Impact 提供十二类开放式证据报告职责及二十四个注册构图，支持白底深绿层级、指标带、
原生柱图、稀疏表格、处理链、数值派生达成条和差异桥。中文、英文与混排使用正体无衬线字体。
当前为 production，可参与自动交付选择；派生形状与旁注编辑后须从 content 重新生成。详见 [设计与边界](clear-impact/intent.md)。

Warm Clay 提供九类暖陶土报告职责与二十个有界构图，使用奶油底、墨棕衬线标题、
陶土证据、粉色编号和角落圆环。柱图与表格为原生对象；中文、英文及混排有实际渲染覆盖。
封面支持手动插图，不接受图片资产绑定；字体不嵌入，当前为 production，可参与自动交付选择。
详见 [设计意图与编辑边界](warm-clay/intent.md) 及 [验收摘要](../../benchmarks/visual/cases/warm-clay/golden-workshop/review.md)。

Amber Ledger 提供八类年度报告职责与十六个注册构图，以暖象牙底、炭黑观点、鼠尾草证据、
正体衬线解释及蜂蜜琥珀焦点组织开放版面。常规柱图、点线、环图和表格为原生对象；极小量图、
差异桥、进度为数值派生形状，编辑后须从 content 重建同步。当前为 production，可参与自动交付选择，字体不嵌入。
详见 [设计意图、验证范围与编辑边界](amber-ledger/intent.md)。

Sky Compass 提供十二类运营复盘职责与二十四个注册构图，以白底、天空蓝观点、海军蓝重点、
浅冰蓝解释栏及开放式原生表格组织证据。封面采用开放式罗盘弧线，保留蓝点页眉、短下划线、基准刻线、
流程虚线及日期刻度；原生环图、趋势柱图、表格和数值派生形状支持编辑，独立标签须从 content 重建同步。
当前为 default，可参与自动交付选择，字体不嵌入。详见 [设计与边界](sky-compass/intent.md) 及 [验收记录](../../benchmarks/visual/cases/sky-compass/golden-operations/review.md)。

## 可编辑图位

下列展示稿使用 `meta.photoMode: "placeholder"`。点击 PowerPoint 编辑视图中图框中央的插图控件，插入后检查主体和边缘。图框内标注的是矩形图框宽高比。弧线、书页和窗格都是可编辑的底图。

| 示例输入                                                               | 版本  | 展示稿位置                                                           | 构图       |
| ---------------------------------------------------------------------- | ----- | -------------------------------------------------------------------- | ---------- |
| [Aqua Civic](aqua-civic/examples/content.json)                         | 1.0.0 | 封面（第 1 页）、双图（第 4 页）                                     | 水岸弧线   |
| [Broadside](broadside/examples/placeholder-content.json)               | 2.2.0 | 图文分栏（第 4 页）                                                  | 橙黑海报   |
| [Cartesian](cartesian/examples/placeholder-content.json)               | 2.2.0 | 图文统计（第 5 页）                                                  | 同心取景环 |
| [Midnight Pulse](midnight-pulse/examples/placeholder-content.json)     | 0.3.0 | 封面（第 1 页）                                                      | 青蓝弧光   |
| [Warm Clay](warm-clay/examples/placeholder-content.json)               | 0.3.0 | 封面（第 1 页）                                                      | 陶器与拱窗 |
| [Editorial Forest](editorial-forest/examples/placeholder-content.json) | 0.3.0 | 特写（第 4 页）                                                      | 三片叶形   |
| [Paper Scholar](paper-scholar/examples/placeholder-content.json)       | 1.2.0 | 案例（第 7 页）                                                      | 书页与书签 |
| [Monochrome](monochrome/examples/placeholder-content.json)             | 0.3.0 | 图文分栏（第 4 页）                                                  | 明暗窗格   |
| [Teal Journal](teal-journal/examples/placeholder-content.json)         | 1.4.0 | 封面（第 1 页）、样本（第 6 页）                                     | 水岸手记   |
| [Carbon Zine](carbon-zine/examples/content.json)                       | 0.1.0 | 封面、目录、特写、全幅、拼图、漏斗、三联、陈述、路线（9 页 20 图位） | 暗房光束   |
| [Citron Press](citron-press/examples/content.json)                     | 0.1.0 | 封面、指标、案例三联、主理人访谈、展望收束（5 页 7 图位）            | 暖灰半调   |
| [Cream Poster](cream-poster/examples/content.json)                     | 0.1.0 | 封面、案例三联（2 页 4 图位）                                        | 剪纸拼贴   |
| [Ivory Yearbook](ivory-yearbook/examples/content.json)                 | 0.1.0 | 封面、实地档案三联（2 页 4 图位）                                    | 阶梯纸雕   |
| [Copper Memo](copper-memo/examples/content.json)                       | 0.1.0 | 封面（plate-right）、实地档案三联（2 页 4 图位）                     | 斜切铜版   |
| [Cerulean Note](cerulean-note/examples/content.json)                   | 0.1.0 | 封面（plate-right）、实地档案三联（2 页 4 图位）                     | 冰蓝线绘   |
| [Mint Outlook](mint-outlook/examples/content.json)                     | 0.1.0 | 封面（plate-right）、实地档案三联（2 页 4 图位）                     | 薄荷线绘   |

不透明图片能覆盖底图和比例。透明图片或留白会露出底图，可在选择窗格中隐藏同页 `S…_Picture1` 后带有后缀的底图和 `Guide`，保留无后缀的图片控件。图注独立可改。

省略该字段或设为 `auto` 可保留原有版式。示意模式禁止同时绑定 `imageSlots`。这八套中只有 Cartesian 的 `image.editorial` 和 Midnight Pulse 的 `cover.photo` 支持清单绑定。升级后请重新生成并核对绑定。其余六套支持在生成的 PPTX 中手动插图。

## Editorial Photo

`editorial-photo` 2.2.0 为 candidate。采用 `photo-journal/v1` 合同，含二十种图文布局及原生陈述、单系列柱图、三列表格。图表接收 3–6 个不同分类，表格含表头共 3–5 行。故事页可用一个 Tabler `icons` 数组项替换刊头标记。

2.2 默认使用 `saffron`，以象牙白和深咖为底色，搭配金黄与柿橙。示意模式下，用可编辑的圆形和曲线标出图框，双联和三联图共享连续的轮廓。填入不透明图片会覆盖底图。使用透明素材或留白时，按图位名检查并移除多余的 `Mat`、`Sun`、`Fold`、`Edge`、`Guide` 对象。指定 `meta.photoPalette` 为 `indigo` 可保留 2.1 的配色和纯色示意。更新后请重新生成并核对实图绑定。

2.1 新增 [图位示意稿](editorial-photo/examples/placeholder-content.json)。设置 `meta.photoMode` 为 `placeholder`，在未绑定图片时保留图文版式。每个图位使用原生图片占位符，编号按页重置，比例表示图框宽高。第 4 页的圆形是底纹，图片框仍为矩形。省略该字段或使用 `auto` 沿用原有阅读和实图逻辑。绑定 `imageSlots` 前须退出示意模式。设计哈希已变更，旧绑定需重新生成并复核。

在 PowerPoint 编辑视图中点击图框中央的插图控件。全幅封面可点击控件露出的一侧。渐变版式的标题板可能完全挡住控件，可尝试在选择窗格中暂时隐藏对应的 `Scrim`，插图后恢复并复核层级。图位说明位于图片下方，使用透明图片或留白时可在选择窗格中移除对应的 `Picture…Guide` 文本框。插图后复核裁切与遮挡。示意稿不验证实图主体保护或透明边缘。

2.0 将坐标轴和图例统一到 14 pt，分类标签预算按六分类时每项 1.05 英寸计算，图例文字可用 6.2 英寸。分类较少时布局按实际数量分配宽度。迁移 1.x 稿件时保留内容字段，重新校验长标签、生成绑定并复核图表渲染。自定义设计须同步 `photo.chartLabels` 的轴区、图例预留宽度和标签高度。

1.4 新增 `inset-left` 和 `inset-right`，在页边距内呈现 3∶2 横图。整套分镜对正文大幅裁剪增加代价，既有显式版式、裁剪限制和放大细节仍有效。绑定图片的页面及图文稿中的陈述页按容量突出短标题、缩小标题与解释的间距。纯阅读版本保持原排版。旧版绑定须重建并审核。

1.3 新增左侧渐变封面 `hero-fade`、右侧渐变场景 `scene-fade` 和跨色块透明图 `cutout-stage`。可显式指定，也可在生图前[规划整套分镜](../../references/create/nova-images.md#plan-a-photo-essay)。原有自动布局不主动使用这三种效果。

1.2 新增右标题板 `hero-right`、宽景封面 `hero-wide`、左竖图 `portrait-left`、左右宽图 `feature-left` 和 `feature-right`。原有页面字段不变。可显式指定或通过[整套构图比较](../../references/create/nova-images.md#scene-review-and-art-direction)试排。宽图两侧的正文空间较窄，指定版式前检查实际文字容量。

旧内容可直接重建。用 `meta.photoPalette` 固定整套配色或选 `auto`。陈述页可指定 `statement` 或 `interlude`。新合同改变设计哈希，旧图文绑定需重新生成和复核。

参见 [Nova Images](../../references/create/nova-images.md) 的槽位、分镜、遮罩和坐标约定。每页图注数必须与所选页型匹配。无图时使用可独立阅读的短句，缺少部分图片时重新选择页型。公开 golden 用印刷作坊演示原生版本，独立图片、透明边缘和部件引线需在私有实图运行中验收。未注册原页换肤或保真迁移。

## Midnight Pulse

Midnight Pulse 提供深黑蓝运营报告、叠层深蓝／深青薄雾、青蓝仪表、开放式衬线诊断表、
差异汇聚、比较、状态治理与路线决策。背景薄雾是原生可编辑路径，不可为通用极简而删除。
当前为 production，可参与自动交付选择；派生形状和独立标签在手工数据编辑后须从 content 重建。
详见 [设计与编辑边界](midnight-pulse/intent.md) 及 [验收摘要](../../benchmarks/visual/cases/midnight-pulse/golden-operations/review.md)。

## core-primitives 职责边界

| 属于 core-primitives（几何安全 + op 生成）             | 不属于 core-primitives（视觉语言）         |
| ------------------------------------------------------ | ------------------------------------------ |
| `nm()`, `assertWithinSlide()`, `grid()`                | 调色板 `C`、具体颜色选择                   |
| `shape()`, `fill()`, `noLine()`, `thinLine()`          | 间距节奏（marginX, gridGap 的具体数值）    |
| `textbox()`, `setText()`, `runFont()`, `tx()`, `box()` | chrome 结构（topBar, footer 的高度/位置）  |
| `withFontFloor()`, `parseFontPt()`, `fontSizeValue()`  | 页型函数（heroSlide, kpiRowSlide 等）      |
| `contrastRatio()`, `readableTextOn()`, `isDarkColor()` | 组件外观（卡片圆角、accent bar 高度）      |
| `icon()`, `addTablerIconPicture()`                     | 具体图标语义选择（哪个 icon 表示某概念）   |
| `cardBox()`, `panelBox()`（结构骨架）                  | 组件内容布局（KPI 圆的位置、编号框的偏移） |
| content schema 校验引擎、fit diagnostics 框架          | 具体页型的 soft/hard limit 数值            |
| `assertWithinSlide` bounds check                       | stylePack/themePack 的选择和解析           |

**判断原则**：如果某段代码换了主题色/间距后仍然正确，它属于 primitives；如果它依赖具体的视觉决策，它属于 DeckKit。

## 校验合同

新增图片式视觉使用[共享原生插画能力](../../references/create/native-visuals.md)，不交付空图片占位。
`shared/native-artwork.mjs` 接收区域、图案与色板角色，返回各套件可复用的原生组件或 xdoc patch；
独立入口为 `scripts/cli/assets/native-artwork.mjs`。绘图逻辑保持共享，套件仅适配自己的区域与合同。

所有 DeckKit 的新建表格默认不使用图标，包括行标、表头和单元格。表格图标字段必须可选，
省略时不输出图标、底圈或预留空隙；只有用户或明确的任务设计要求选择图标时才启用。
标准示例遵守无图标默认，显式图标兼容入口不构成其他任务的默认授权。

`validate-content.mjs`、DeckKit build 胶水和 benchmark CLI 调用
`shared/validate-deckkit.mjs` 的 `validateDeckkitContent(content, { deckkit, mode })`。
它先运行 core 的 `validateContent`；只有 catalog 注册了 `designContract` 的套件才增加
合同与语义检查、逐实例的文字容量估计。未迁移套件保持原有行为。直接调用 core 校验
不包含这些额外检查。

`validateContent` 返回：

- `errors`：阻塞性 schema、catalog 或 fit 问题。
- `warnings`：非阻塞 density / fit / catalog 风险。
- `fitDiagnostics`：结构化容量诊断，包含 `slideIndex`、`slideType`、`severity`、`code`、
  `path`、`value`、`limit`、`blocking` 和 `suggestedActions`。
- `normalizedContent`：当前与输入一致，保留给后续规范化。

当前页型级 fit diagnostics 已覆盖 `heroSlide`、`kpiRowSlide`、`multiCardSlide`、
`benchmarkSlide`、`timelineSlide` 和 `askSlide`，并包含长 Latin token 风险检查。

`catalog.json` 可声明以下交付与选型合同：

- `layoutContract`：按 DeckKit / 页型声明必填数据槽位、任一满足槽位组、允许的
  `layoutId`、`customOps` 策略和 `assetSlots`。draft 默认给 warning，delivery 可通过
  `deliverySeverity` 升级为 error。
- `diversityGate`：按页型分组检查长 deck 的版式多样性、必需叙事组和连续重复组上限，
  避免整套 deck 退化成同一种卡片页。触发时的 `fitDiagnostics` 会同时给出
  `usedGroups`、`missingGroups`、`groupMembers` 和 `slideGroups`，因此 Agent 可以直接
  选择替代页型，不必另查 catalog。
- `visualGrammar`：声明 DeckKit 的视觉语言合同，包含定位、气质、布局原则、
  signature elements、字体/色彩节奏、composition rules 和 avoid 清单。它让 Agent 在
  选择 DeckKit 后知道"这套页面应该长什么样"，并在 readiness audit 中阻止缺少风格合同的
  production/default DeckKit 进入交付。

这些 gate 属于 DeckKit 元数据，不属于单个 deck 的临时 patch。设计合同规则放在合同模块，
不要把特定风格下沉到 core。通用入口共享校验；构建和标准 create runner 还会保存设计计划、
检查应用后的对象和原生数值。详见 `../../references/create/design-contracts.md`。

合同路线包括 Consulting Dark、Biennale、Cartesian、Broadside、Long Table、Swiss Grid、McKinsey Blue、Black Gold、Green Slate 与 Clear Value 等风格；完整套件列表以 catalog 为准。Consulting Dark 2.1 保留深蓝首尾与大小不同的圆形装饰，
所有内容页统一深蓝底，以暖白正文、暖铜数字、浅青输出关系和开放台账、比较栏、共享时间轴替换重复切角面板，提供十类职责、二十个注册布局及英文完整示例；支持中文和混排，
原生条形图保留负数、零与极小值，表格逐格回读。字段迁移和编辑同步边界见 `consulting-dark/intent.md`。
Black Gold 增加原生表格逐格回读、单焦点与
期刊图表/表格规则；Green Slate 增加深色策略报告构图、带底色标签、形状内编号、按时长分配的
阶段路线图和独立说明区。Clear Value 增加白底衬线研究报告、多图证据板、可变列矩阵、原生环图、
预测柱虚线边界和面积成比例的可编辑圆。candidate 状态不等于 production/default 交付资格。开发者从设计规范和
参考图迁入新风格时，使用仓库内 deckkit-maker 的 design-source 路线，保持运行时自包含。

`layoutContract.slideTypes.<slideType>.assetSlots` 是页型的图片槽位合同。它是一个以语义
slot id 为键的对象，每项至少说明 `kind`、`acceptsAsset` 和
`placeholderBehavior`，还可以给出 `labelSlot` / `captionSlot` 与 `note`。槽位参考会把
这些信息输出为单独的 Asset slots 表；当 `acceptsAsset` 为 `false` 时，该页型只会渲染
占位框，`content.json` 的 `imageSlots` 不能注入真实图片，校验器会在 delivery 模式阻止
这种误用。`acceptsAsset: true` 的页型通过 `assets_manifest.json` 解析 asset id；build
生成短的 `assetSource.path`，runner 再把 manifest 所在目录作为 `--asset-root` 传给 xdoc。
没有绑定时是否保留占位框由该页型自己的 `placeholderBehavior` 决定。

`visualGrammar` 不是运行时代码，也不替代页型函数、schema、layout contract 或 diversity gate。
它只约束 DeckKit 使用方式和内容创作方向：选中 DeckKit 后，把 `positioning` 用作风格判断，
用 `signatureElements` 和 `compositionRules` 指导页面构成，用 `avoid` 拦截不匹配的视觉选择。
不要因为有 visual grammar 就在 content 里塞 `customOps` 或临时坐标。

## 使用方式

```bash
node <skill-root>/scripts/cli/deckkits/slots.mjs \
  --deckkit consulting-dark \
  > deckkit-slots.md

node <skill-root>/assets/deckkits/validate-content.mjs \
  content.json \
  --deckkit consulting-dark \
  --mode delivery

node <skill-root>/scripts/cli/create/build.mjs \
  --deckkit consulting-dark \
  content.json \
  -o patch.json \
  --quality-json quality.json
```

不要为普通交付手写每次一份的 `build.mjs`。只有在开发或调试 DeckKit 本身时，才临时导入
`.kit.mjs` 调用 `createDeck(content)`。

## 图标使用

DeckKit 需要 Tabler 图标时，使用 `createOps()` 返回的 `icon()` 或直接使用
`shared/icon-assets.kit.mjs`。它通过 skill 内的图标入口读取 `assets/icons/tabler-icons.{catalog,outline,filled}.tsv`，并把 SVG
内联为 `add-image` 的 `bytesBase64 + mimeType`，不依赖网络、临时 SVG 文件或 Tabler
源码目录：

```js
const p = createOps()
p.addSlide(0, '0B1020')
p.icon(0, 'S0_StatusIcon', 'chart-line', 0.72, 0.72, 0.28, 0.28, {
  color: 'C8583A',
})
```

查找图标时使用 agent 入口，避免把全量 SVG 读入上下文：

```bash
node <skill-root>/scripts/cli/assets/icons.mjs search "analytics dashboard" --style outline --limit 12 --json
node <skill-root>/scripts/cli/assets/icons.mjs get chart-line users presentation --style outline --json
```

图标包覆盖 Tabler `outline` 和 `filled` 全量图标。刷新 pack 与 license 时运行
`node <skill-root>/scripts/cli/assets/icons.mjs generate --source-root <tabler-icons-checkout>` 和
`node <skill-root>/scripts/cli/assets/icons.mjs generate --source-root <tabler-icons-checkout> --check`（也可改用 `TABLER_ICONS_ROOT` 环境变量指定 checkout）。

## 版本规则（semver）

| 修改类型                                                      | 版本  |
| ------------------------------------------------------------- | ----- |
| 修复 DeckKit 逻辑 bug；放宽过严校验（不影响已验证样例）       | patch |
| 新增页型或可选字段；放宽验证（接受更多输入）                  | minor |
| 删除/重命名字段；收紧验证（拒绝原来合法的输入）；改变布局容量 | major |

## 冻结准入

1. `validate-content` 通过，只有可解释的非阻塞 warning
2. `cli/create/build.mjs` 可重复生成稳定 patch 和 `quality.json`
3. DeckKit benchmark 的 repo-indexed cases 全部通过；新 kit 至少要有 golden case，stress /
   mixed-language 可在 `.tmp` 做审查而不入库
4. `node <skill-root>/scripts/cli/deckkits/readiness.mjs --deckkit <id> --target candidate --benchmark-mode required-live` 通过
5. `xdoc pptx apply --dry-run --json` 通过
6. `xdoc pptx vision-check out.pptx --json` 的 high/medium 为 0
7. PNG contact sheet 和逐页检查通过
8. catalog 记录版本、visual grammar、验证命令、示例路径和已知限制

当前 readiness audit 会明确报告 candidate / delivery / default 三个结论。
benchmark CLI 已接入逐页 PNG 与 contact-sheet 机器 gate；新增 DeckKit 只有在人工视觉复核、
catalog 质量字段和已知限制满足晋级要求后，才能提升为 `production` 或 `default`。

## Catalog 质量元数据回写

benchmark 通过后，用 catalog update 工具把机器可证明的结果写回
`assets/deckkits/catalog.json`：

```bash
node <skill-root>/scripts/cli/deckkits/catalog-update.mjs \
  --deckkit consulting-dark \
  --write
```

该命令只更新 `quality.lastBenchmark`、`quality.vision` 和
`quality.benchmark`，默认不改变 `readiness`，也不会把人工 PNG review
结果假定为通过。人工复核完成后，再显式写入 hard defect 数：

```bash
node <skill-root>/scripts/cli/deckkits/catalog-update.mjs \
  --deckkit consulting-dark \
  --manual-hard-defects 0 \
  --write
```

只有逐页 PNG 和 contact sheet 人工检查完成、`manualHardDefects=0`、benchmark
和 vision gate 均通过后，才可以带 `--readiness production` 或
`--readiness default`，且必须同时带 `--confirm-manual-png-review`。否则工具会拒绝
promotion。

## 新增 DeckKit 流程

1. 从已验收的视觉基线提取身份与构图，集中放入 `<id>/design.json`、`intent.md` 和 `<id>.kit.mjs`。
2. 内容数据放入 `<id>/examples/content.json`，开发胶水为同目录 `build.mjs`。
3. 写 `<id>/schemas/<slideType>.schema.json` 和 slot budget；复用注册执行组件与共享校验。
4. 跑验证矩阵（文本长度 × 语言 × 密度 × 主题 × 页数 × 页型组合）
5. 在 `catalog.json` 注册，绑定最新 canonical 逐页审查、benchmark 和 readiness 结论。

`blue-research` 为白底海军蓝研究报告套件，提供 10 种职责、20 种注册构图；保留刊头、
指标椭圆链、蓝阶矩阵、差异桥、数值短条、时间节点、递升阶段与证据结论。当前为 production，
可参与自动交付选择；能力与同步边界见 [intent](blue-research/intent.md)，验收范围见
[benchmark review](../../benchmarks/visual/cases/blue-research/golden-learning/review.md)。

`carbon-zine` 0.1.0 为炭黑底高对比编辑画报套件（`carbon-zine/v1`），提供 12 种页面职责、
24 种注册构图；以纯炭黑（`#000101`）、纯白层级、封面专属红至品红 11 柱均衡条、描边胶囊标签、
阶梯筛测漏斗、错位三联图、单色原生柱图/环图及开放细线原生表格组织叙事，支持中文、英文与混排。
图位默认由暗房单色原生矢量与透明可填图矩形（`*_Fill_*`）构成，可在 PowerPoint 中直接“形状填充 → 图片”换图。
当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](carbon-zine/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/carbon-zine/golden-nocturne/review.md)。

`citron-press` 0.1.0 为暖灰纸底与柠檬黄信号的编辑杂志套件（`citron-press/v1`），提供 12 种页面职责、
24 种注册构图；以暖灰纸（`#E5E3DD`）、纯黑结构对比、柠檬黄（`#FFD200`）高亮与六色章节印刷色板组织叙事，
保留左上齐边胶囊标签、封面弧切暗调版画与底栏、权重比例时段条、白/章节色/纯黑三栏行动矩阵、反黑引语跨页，
并扩展原生单系列柱/条图、原生环图、开放细线原生表与四季波次路线图，支持中文、英文与混排。
图位采用暖炭黑半调原生矢量与透明可填图矩形（`*_Fill_*`），可在 PowerPoint 中直接“形状填充 → 图片”换图。
当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](citron-press/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/citron-press/golden-almanac/review.md)。

`cream-poster` 0.1.0 为奶油纸底与番茄红／钴蓝硬边拼贴海报套件（`cream-poster/v1`），提供 12 种页面职责、
24 种注册构图；以连续暖奶油纸（`#F3E8D4`）、炭黑墨色（`#171717`）、番茄红（`#F05A39`/`#C93E22`/`#B83319`）与
钴蓝（`#2657D7`）平涂硬边几何组织叙事，保留封面斜切红条与荧光黄绿日期签（`#D9F04A`）、对比比例条、四色块矩阵、
三栏钴蓝编号路径、分段箭头时长条、七日单线时间轴、无卡片 KPI 阵列、圈注截止清单与三步漏斗，以及奶油/暗底荧光绿 CTA 双模式收尾，
并扩展原生单系列柱/条图、开放细线原生表（默认无图标）与可编辑剪纸拼贴图位（`*_Fill_*`），支持中文、英文与混排。
当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](cream-poster/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/cream-poster/golden-harbor/review.md)。

`ivory-yearbook` 0.1.0 为暖米纸底与编辑荧光标记的机构年鉴与年度报告套件（`ivory-yearbook/v1`），提供 12 种页面职责、
24 种注册构图；以连续暖米纸（`#F2EFE6`）、纯黑观点标题（`#000000`）、深海军蓝（`#05225A`）与暖石炭灰（`#B8B2A2`）对比，
辅以七色高对比荧光标记（金黄、翠绿、粉红、淡紫、玫瑰、蜜桃、薄荷，均配纯黑字）、原生双系列/多期柱图、开放细线原生表（默认无图标）、
100% 构成条、二维气泡坐标图、供需缺口条、三格影响度风险台账、三路径情景扇形图，以及深海军蓝阶梯色块章节页、交替节点时间轴与
可编辑阶梯纸雕图位（`*_Fill_*`），支持中文、英文与混排。
当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](ivory-yearbook/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/ivory-yearbook/golden-rail/review.md)。

`copper-memo` 0.1.0 为暖羊皮纸底与焦铜／深海军蓝结构的机构投委会备忘录套件（`copper-memo/v1`），提供 12 种页面职责、
24 种注册构图；以连续暖羊皮纸（`#F4F0E7`）、全高左侧焦铜结构条（`#A9472C`）、4–5 段咬合式顶部箭头导航（`#22324B` 激活 / `#D5D1C9` 未激活）、
焦铜观点标题与模块横带（`#B14E31`）、深海军蓝开放细线原生表（默认无图标、零竖线）、浅粉铜假设注记块（`#EBDDD4`）、原生环图／折线图／双系列柱图，
以及数据派生的分段诊断板、现金流瀑布桥、足球场估值区间条、情景概率轨道与三组色条治理清单组织叙事，支持中文、英文与混排；
`memoPropositionSlide` 与 `memoApprovalSlide` 支持可选 Tabler 语义图标，`memoDossierSlide` 与封面 `plate-right` 提供轻量可编辑斜切铜版图位（`*_Fill_*`），
可在 PowerPoint 中直接“形状填充 → 图片”换图。当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](copper-memo/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/copper-memo/golden-northstar/review.md)。

`cerulean-note` 0.1.0 为纯白纸底与湖蓝／葡萄紫层级的机构研究备忘录套件（`cerulean-note/v1`），提供 12 种页面职责、
24 种注册构图；以连续纯白底（`#FFFFFF`）、葡萄紫观点标题与引语（`#490E5A`）、湖蓝数据条与标记（`#00A1C7`／白字表头采用 WCAG AA `#007696`）、
深湖蓝正文与章节侧栏（`#072535`）及冷冰灰行底／象限底纹（`#EEF3F8`）组织叙事，涵盖原生柱图／双系列折线图、开放细线原生表（默认无图标、零竖线）、
数据派生内嵌比例条、配平瀑布桥、二维定位／风险象限散点、四指标证据条、季度菱形催化剂轴、绿红三角权衡清单与橙点问答页，支持中文、英文与混排；
`noteSectionSlide` 与 `noteDecisionSlide` 支持可选 Tabler 语义图标，`noteDossierSlide` 与封面 `plate-right` 提供轻量可编辑冰蓝线绘图位（`*_Fill_*`），
可在 PowerPoint 中直接“形状填充 → 图片”换图。当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](cerulean-note/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/cerulean-note/golden-corridor/review.md)。

`mint-outlook` 0.1.0 为纯白纸底与午夜蓝／薄荷绿／薰衣草紫层级的机构年度展望与投委会套件（`mint-outlook/v1`），提供 12 种页面职责、
24 种注册构图；以连续纯白底（`#FFFFFF`）、午夜蓝观点标题与重规则线（`#000533`）、电光钴蓝重点强调（`#001AFF`）、
霓虹薄荷信号标记与执行门槛（`#1EFF8F`）、软薄荷圆角结论条（`#A5FFD2`/`#D2FFE9`）及薰衣草紫对比轨道（`#A29AFF`/`#DAD7FF`，纸面文字加深为 WCAG AA `#5147B8`）组织叙事，
仅在 `outlookSectionSlide`（`navy-mosaic`）保留满版午夜蓝底与薄荷绿箭头磁贴／圆角马赛克，涵盖配平瀑布桥、原生多系列折线图与簇状柱图、
开放细线原生表（默认无图标、零竖线、单段单元格）、三栏盈利结构与指标栏、四栏专题与浅薄荷聚焦面板、三路径情景扇形图、风险进度台账及两阶段执行门禁轴，支持中文、英文与混排；
`outlookBridgeSlide` 与 `outlookFourcolSlide` 支持可选 Tabler 语义图标，`outlookDossierSlide` 与封面 `plate-right` 提供轻量可编辑薄荷线绘图位（`*_Fill_*`），
可在 PowerPoint 中直接“形状填充 → 图片”换图。当前为 candidate，须显式选择；能力、同步边界与验收记录见 [intent](mint-outlook/intent.md) 及
[benchmark review](../../benchmarks/visual/cases/mint-outlook/golden-storage/review.md)。
