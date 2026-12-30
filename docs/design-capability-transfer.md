# 跨套件验证同一份证据

[路线图 M4.2](design-roadmap.md#m4-deckkit-能力迁移) · [原始查询](design-capability-query.md) · [成对构建](../tools/deckkit-transfer.mjs) · [输入适配](../tools/lib/deckkit-transfer.mjs) · [原生回读](../tools/lib/deckkit-transfer-readback.mjs) · [回归测试](../tools/tests/deckkits/transfer.test.mjs)

**三个表达需求各有两套实机样稿。** 两套能共同承载的范围分别是同序数据、三站逻辑交接和同一张照片的全貌与局部。整稿的页数和结构可以不同。指定同页双图、实测路径或跟随节点的箭头时，需要单独核对这些条件。

## M4.3 可用的证据

| 查询                 | Cartesian 2.2.0                                | 另一套的实际布局                                                                                    | 选型边界                                                                                               |
| -------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ordered-comparison` | 第 4 页 `wide`，左右两张原生柱图               | Clear Impact 0.2.0 第 1 页 `side` 原生表并列四季数据，再用 `chartLeft` 和 `chartRight` 分页解释     | 两套都能按同一分类顺序比较。要求两张原生图同页时，本轮只有 Cartesian 满足。                            |
| `directed-path`      | 全貌和对照用独立自由曲线，局部用绑定连接符     | Clear Impact 第 2 页 `chartLeft` 列出两条站序和站数，第 3 页 `chain` 用决策故事的绑定连接符复现局部 | 普通流程页的独立箭头不算绑定。Clear Impact 的反馈虚线表示回看，不能当作返程或物理轨迹。                |
| `overview-detail`    | 第 1、2 页使用同一照片、方形图框和独立的流程图 | Editorial Photo 2.2.0 的 `editorial-left` 保留全图，`editorial-right` 按原锚点和新宽高比取景        | 目标页用文字保留站序。需要绑定的流程图时只计入 Cartesian。没有定位依据或有效照片时不返回照片迁移结果。 |

Cartesian 的运营稿在同一视野内显示两种趋势。Clear Impact 先让读者核对逐季数值、单位和计算口径，读图时要翻页。路线稿中，Cartesian 保留绕行的位置，Clear Impact 将站数、交接与待确认职责分开。Editorial Photo 用交替的大图和衬线标题让读者查看照片细节，原路线稿则给节点及连线留出更多空间。

首轮没有出现需要 Swiss Grid 排版或 Blue Research 密集布局才能解决的容量问题。两套未试装。当前缺口集中在同页图表数量和物理路径语义。维护工具不改生产过滤、排名、套件注册或既有调用。不同布局使用原套件的解析器和渲染器。M4.4 的[公共算法与复用验证](#公共算法与复用验证)只覆盖已有成对样稿的计算。

## 成对回放

在仓库根目录运行。每次 `--out` 指向一个尚不存在的目录。两侧使用同一个输入、xdoc 和字段日期，各自走完整的标准 Create 机器检查。任一侧失败时，保留已生成的诊断文件，整组不出具 `transfer.json`。

```sh
mkdir -p .tmp
run=$(mktemp -d .tmp/m42-XXXXXX)
export XDOC_TEST_BIN="$(command -v xdoc)" XDOC_FIELD_DATE=2026-12-26
node tools/deckkit-transfer.mjs ordered-comparison --out "$run/data"
node --input-type=module -e "import {operationsSource} from './tools/tests/helpers/operations-pilot.mjs'; console.log(JSON.stringify(operationsSource(true)))" > "$run/revised.json"
node tools/deckkit-transfer.mjs ordered-comparison --input "$run/revised.json" --out "$run/revised"
node tools/deckkit-transfer.mjs directed-path --out "$run/links"
node tools/deckkit-transfer.mjs directed-path --input tools/tests/fixtures/design-roadmap/alternate-route.json --out "$run/alternate"
```

照片沿用[既有实验](../tools/route-study.mjs)的本地素材。将 `ROUTE_STUDY_PHOTOS` 指向存有[指定原图](../tools/tests/fixtures/design-roadmap/photos.json) `earth.jpg` 和 `rise.jpg` 的目录。也可直接复用已有实验输出中的源 JSON、清单和同目录的 `subject.jpg`。不从网络下载，不把照片打包进套件。

```sh
node tools/route-study.mjs photos "$run/photos" "$ROUTE_STUDY_PHOTOS"
for name in earth rise; do
  node tools/deckkit-transfer.mjs overview-detail \
    --input "$run/photos/$name.json" \
    --assets "$run/photos/$name/assets_manifest.json" --out "$run/$name"
done
node tools/run-tests.mjs deckkits/transfer.test.mjs
```

每组从 `transfer.json` 的 `scope`、`limits` 和 `checks` 开始查。两侧记录套件版本、实际页码、原生对象、源数据与候选摘要、字体和逐页 PNG 摘要。页码从 1 开始，照片裁切值按左、上、右、下排列，100000 代表 100%。实际文件位于组目录下的 `<套件 ID>/candidate.pptx` 和 `<套件 ID>/visual-evidence/candidate/slide-<页码>.png`。报告只证明本次输入和指定范围，未验证其他输入、宿主放映或读者偏好。

## 运行记录

2026-12-26，`m42-4nCMdl/04`，macOS、Node 24.23.0、xdoc 0.50.0 (81b2710a)，固定字段日期 2026-12-26。可执行文件 SHA-256 为 `4e3c717ab276d3f7912f8186f0784ca652c312bbf6d64f56533f212fcba4dccf`。6 组、12 份候选、42 页，vision 高中低均为 0，渲染对比度检查通过。与第 03 轮逐份比对，PPTX 及逐页 PNG 摘要相同。

- **改数**　检查两侧的图表分类键、系列、数值和嵌入工作簿，以及目标表格全部 20 个单元格。Q4 成功率从 99.1% 改为 97%，估算失败数由 2,790 变为 9,300，首尾结论从减少 4,410 次变为增加 2,100 次。Clear Impact 第 2 页请求量图未变。
- **换路线**　逐条检查实际连接符的端点文字、绑定和箭头方向。原稿为 B 分拣 → C 复核 → D 装箱，换题后为 B 分拣 → D 装箱 → E 出口。Cartesian 局部由第 3 页移到第 2 页，两份目标稿的流程仍在第 3 页。另核对原路线和提案的完整站序。
- **换照片**　对照每张嵌入图片的 SHA-256、锚点、四边裁切、署名和站序。两侧全图均无裁切。Apollo 17 的局部左右各裁 14%，目标画框上下各裁 19.944%。换成 Apollo 8 后仍保留偏心锚点 (0.566, 0.519)。Cartesian 第 3 页 PNG 未变。
- **复核**　首轮 Clear Impact 的成功率说明及换题流程副标题出现前景色无法确认的提示。精简重复说明，改用明示实线箭头含义的副标题，再用同样的门禁复跑。检查了两轮页面总览和关键页。Clear Impact 个别字符回退到 Arial Unicode MS，Editorial Photo 的 PingFang SC 替换为 Noto Sans SC，包含 700 字重解析到 400 的情况。实际交付仍须复核目标字体和完整页面。

本轮新增 6 项测试，覆盖改数、换题、缺少锚点、图片被替换、表格单元格及箭头方向被篡改。照片单元测试使用合成 JPEG，实机检查使用两份既有素材。提供 `XDOC_TEST_BIN` 和 `ROUTE_STUDY_PHOTOS` 后，统一回归复跑 1,562 项通过、11 项条件跳过、零失败。首次全量运行有一项守护进程测试在清理临时目录时报告 `ENOTEMPTY`，单独复跑和整轮复跑均通过。smoke 与 strict public audit 通过。

## 可选选型复测

M4.3 已接入[选择器](../pptx-nova/scripts/cli/deckkits/select.mjs)和 [Create 设计上下文](../pptx-nova/scripts/cli/design/context.mjs)。两者与本页的成对验证共用[试装实现](../pptx-nova/scripts/lib/deckkits/capability-fit.mjs)。见[输入与硬约束](../pptx-nova/references/create/deckkit-mode.md#optional-capability-trials)和[选型回归](../tools/tests/deckkits/capability-selection.test.mjs)。

```sh
cd pptx-nova
node scripts/cli/deckkits/select.mjs --scenario 'operating review' --language zh --density normal \
  --capability ordered-comparison --input assets/examples/create/ordered-comparison.json --json
node scripts/cli/deckkits/select.mjs --deckkit cartesian --capability directed-path \
  --input assets/examples/create/directed-path.json --require bound-links,physical-path --json
node scripts/cli/design/context.mjs --workflow create --capability overview-detail \
  --input assets/examples/create/directed-path.json --require bound-links
```

照片复跑沿用成对回放的 `<组>/cartesian.json` 和 `<组>/cartesian/assets_manifest.json`，分别传给 `--input` 和 `--assets`，再加 `--require photo-crop`。程序接口为 `selectDeckKit({ capability: { name, input, require, assets } })`。其中 `input` 是任务对象，`require` 是可选的硬约束数组，`assets` 是显式清单路径。查询只检查约定的表达及对象，任务中的自由文本仍由作者核对。

**运行记录**　2026-12-26，`m43-CKJFUh`，Node 24.23.0。对照 [M3.9 的两条固定输入](design-roadmap.md#为什么在-m4-前做)，保持 `language=zh`、`density=normal`、`target=delivery`。用本页的两份季度数据试装同序对照。人工核对范围限于 Cartesian 和 Clear Impact 的已验证布局，原始简报中的订单归因和责任安排仍需另行验证。

| 输入                  | 普通选型前 3 / 前 5 命中数 | 加同序试装后前 3 / 前 5 命中数 | 试装后排序              | 普通选型耗时 | 两份数据的试装选型耗时 |
| --------------------- | -------------------------- | ------------------------------ | ----------------------- | ------------ | ---------------------- |
| 宽泛运营复盘          | 0 / 0                      | 2 / 2                          | Cartesian、Clear Impact | 1.40 ms      | 27.13、25.78 ms        |
| 显式 operating review | 1 / 1                      | 2 / 2                          | Clear Impact、Cartesian | 1.35 ms      | 25.62、25.61 ms        |

同一进程每组预热一次，计时 16 次取中位数，包含读目录和候选试装，不含进程启动、输入 JSON 读取、渲染或人工判断。宽泛输入下 Cartesian 和 Clear Impact 原排第 9、11，故在排序截断前试装。另以同样两组过滤条件回放两份路线和两份照片，路径耗时 40.60–44.22 ms，照片耗时 20.26–34.06 ms。6 份输入 × 2 组过滤条件各返回两套，已验证范围内漏选 0，未评估使用者决策耗时或未试装套件的真实能力。

- **证据**　逐份比对 `m42-4nCMdl/04` 中 12 份候选的 `content.json` 和 `patch.json`，内容及绘制指令均一致。选型返回实际试装页码、标题、布局、必填槽、容量、原生对象计数及摘要。样例对应本次输入，不沿用固定展示稿页码。选型本身不渲染、不授予交付资格。
- **兼容**　不传能力参数时，默认、两条固定输入、default、显式页型及 candidate 共 6 组结果与接入前完整 JSON 一致。对照 `8ac5b271`，26 个保留 ID 均可按名选择，4 个移除 ID 和 37 个移除页型均无替代命中。沿用[迁移说明](design-consolidation.md#交接复核)。
- **边界**　只调用通过原有资格检查且与指定身份一致的套件。命中后按原分数排序。缺少必需对象或素材记为 `missing`，试装失败记为 `unfit`，没有验证依据或使用外部目录记为 `unknown`。均不自动选中。没有调整任何套件、生产等级或推荐权重。
- **回归**　启用本地 xdoc 0.50.0 (81b2710a) 和两张照片，固定字段日期为 2026-12-26。统一测试 1,568 项通过、11 项条件跳过、0 失败。smoke 和 strict public audit 通过。

## 公共算法与复用验证

M4.4 以 M4.2 的两份独立输出为对照。复用发生在 Create 运行时，输入适配与布局选择仍由[各套件的试装入口](../pptx-nova/scripts/lib/deckkits/capability-fit.mjs)负责。三项计算都不按套件 ID 分支。

| 计算                                                               | 原来的维护点                                                            | 现在共享的结果                                                                                                                                                    | 各自保留的决定                                                                                                                             |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [季度对照](../pptx-nova/scripts/lib/create/request-comparison.mjs) | Cartesian 生成系列，Clear Impact 按六页的固定顺序取数，另算表格中的千次 | 沿用 [requestEvidence](../pptx-nova/scripts/lib/create/request-evidence.mjs) 的键对齐与取整。统一从观测行生成有单位的系列、首尾变化和结论。表格直接使用同一组数值 | Cartesian 安排双图、字级、重点色和公式换行。Clear Impact 独立构建对照表和分页图，无需构造 Cartesian 页面                                   |
| [路线证据](../pptx-nova/scripts/lib/create/route-evidence.mjs)     | 两处计算焦点前后站，各自查找标签                                        | 校验原路线、提案和文案对应关系，按声明的通行顺序提取三站，按 ID 查找地点                                                                                          | Cartesian 决定物理投影和局部节点位置。Clear Impact 生成交接链，Editorial Photo 采用站序文字。后两者不继承场地比例                          |
| [裁切区间](../pptx-nova/scripts/lib/images/geometry.mjs)           | 方形局部和按画框裁切各有一份焦点限位公式                                | `focalInterval` 将单轴窗口限制在可用范围内，返回未舍入的两端裁切比例                                                                                              | Cartesian 保留方形窗口和原精度。Editorial Photo 按实际画框重新取景，沿用 `subjectCrop` 的 8 倍放大上限和十万分位舍入。两者保留原字级和留白 |

**反例和边界**　100 次请求、成功率 96.5% 时，两侧都得到估算失败 4 次。首尾相同则写“持平”。倒排地点记录不能改变交接方向，修改站名后必须重新核对文案。照片锚点贴边时只移动取景窗口。输入 `span=0.1` 时，Cartesian 可取局部，Editorial Photo 会超出放大上限，选择器保留失败原因。没有统一两套的容量或裁切限制。见[跨套件回归](../tools/tests/deckkits/transfer.test.mjs)。

**运行记录**　2026-12-26，`m44-cjuoap/01`，Node 24.23.0，xdoc 0.50.0 (81b2710a)，二进制摘要与 M4.2 一致，`XDOC_FIELD_DATE=2026-12-26`。

- 改前冻结 6 组选择报告、12 份独立试装结果及 24 份运营稿规划结果。后者覆盖两组数据、两类受众、是否展示差值以及单图、双柱图和折线配柱图。改后 42 组 JSON 摘要全部相同。
- 用 `m42-4nCMdl/04` 每组的 `cartesian.json` 和相应照片清单按[成对回放](#成对回放)重建。12 份候选通过标准 Create、原生对象回读与渲染对比度检查。vision 高、中、低均为 0。逐份核对输入、内容、绘制指令、PPTX、字体解析记录及全部 42 页 PNG，均与原样稿一致。每组的 `transfer.json` 保留样稿与页面摘要，汇总见本轮 `comparison.json`。
- 复核页面总览，双图与分页图、空间路径与交接链、照片配节点与交替大图仍可区分。原有字体回退仍在，包括 Editorial Photo 的 PingFang SC 700 解析为 Noto Sans SC 400。未验证 PowerPoint 宿主放映或读者偏好。
- Cartesian、Clear Impact、Editorial Photo 逐套运行投影生成和 `--check`，均通过且无投影差异。未变更套件、共享绘图核心、注册合同、版本或生产资格。复跑使用现有三套的真实样稿，未执行套件晋级。
- 新增 4 项回归。启用同一 xdoc 和两份照片后，统一测试 1,572 项通过、11 项条件跳过、0 失败。改前和改后 smoke 与 strict public audit 均通过。

### 提交前复核

运行 `m4review-o9WZoS` 复测 6 组旧选型和 42 组改前摘要，结果一致。用同一运行时和字段日期将 Apollo 17 锚点改为 (0.78, 0.75)，并把路线对照移到首页。旧样稿仍能看到锚点，但四边取景与新输入不符，回读会拒绝。重新生成后，Cartesian 第 3 页裁切为 [28000, 28000, 0, 0]，Editorial Photo 第 2 页为 [28000, 39888, 0, 0]，两份实机候选均通过回读和渲染对比度检查，vision 高中低均为 0。

复核另覆盖清单嵌套路径、署名冲突、缺失清单、低于 PPTX 精度的裁切、路线必填项和符号链接路径。查询与选型共用逐页布局和容量检查。统一回归 1,576 项通过、11 项条件跳过、0 失败。smoke 与 strict public audit 通过。
