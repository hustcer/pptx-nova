# 用作品验证 DeckKit 表达能力

[路线图 M4.1](design-roadmap.md#m4-deckkit-能力迁移) · [查询入口](../tools/deckkit-query.mjs) · [回归测试](../tools/tests/deckkits/query.test.mjs)

生产选择器的可选入口见 [M4.3 选型与复测](design-capability-transfer.md#可选选型复测)。以下记录 M4.1 的单套件开发查询。

首轮使用[两份定稿的修订方案](design-study.md)和 Cartesian 2.2.0。查询在仓库维护端运行，不参与生产选型。报告中的 `production` 是套件的现有等级，`study-only` 限定本轮表达的使用范围。其余 25 套列在 `unknown`，尚未试装。

| 表达需求     | 查询名               | 固定样例中的实际布局                                 | 在样例中检查什么                                                                                             |
| ------------ | -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 同序数据对照 | `ordered-comparison` | 运营稿第 4 页，`cartesianComparisonSlide / wide`     | 两张原生柱图按 Q1–Q4 排列。请求量单位为千次，估算失败数单位为次。核对分类键及方向，不能跨图比较柱高。        |
| 带方向路径   | `directed-path`      | 路线稿第 1–3 页，`cartesianSceneSlide / wide`        | 第 1 页用 7 条独立自由曲线对比原路径和提案，第 2 页用 4 条箭头给出全貌，第 3 页用两条绑定连接符表达交接。    |
| 全貌与局部   | `overview-detail`    | 同一份路线稿第 2、3 页，`cartesianSceneSlide / wide` | 从 A–E 定位 C，再取 B、C、D 三站。局部保留身份和次序，不保留空间比例。带照片时另查同图摘要、锚点及四边裁切。 |

## 如何复跑

在仓库根目录执行。默认只用 Node，读取[运营输入](../tools/tests/helpers/operations-pilot.mjs)或[路线输入](../tools/tests/fixtures/design-roadmap/route.json)，按[修订方案](../tools/lib/design-directions.mjs)生成整稿。可用 `--input` 替换为同一任务合同的 JSON。

```sh
node tools/deckkit-query.mjs ordered-comparison
node tools/deckkit-query.mjs directed-path
node tools/deckkit-query.mjs overview-detail --input tools/tests/fixtures/design-roadmap/alternate-route.json
```

`required` 是任务层输入，`requiredSlots` 是页型所需字段。整稿经过实际布局解析、容量检查和绘制指令生成后才返回 `evidence: patch`。按 `view` 找角色，按从 1 开始的 `page` 找实际页。每页包含已选布局、文字估算高度与可用高度、各类原生对象数，以及图表序列或分组站点。保留 `capacity.warnings`。缺数据、超容量、无效路径或照片校验失败时退出码非零，错误写入标准错误。

用 `--out` 指向尚不存在的目录，可额外生成可打开的样例。每个查询独立走标准 Create，绑定实际 patch、PPTX 和样例 PNG。成功后读取各目录的 `query.json`。仅 `create-candidate` 有实机证据，仍需独立视觉审查。

```sh
mkdir -p .tmp
run=$(mktemp -d .tmp/m41-XXXXXX)
export XDOC_TEST_BIN="$(command -v xdoc)" XDOC_FIELD_DATE=2026-12-26
for q in ordered-comparison directed-path overview-detail; do
  node tools/deckkit-query.mjs "$q" --out "$run/$q"
done
node tools/deckkit-query.mjs ordered-comparison --input "$run/ordered-comparison/ordered-comparison.json"
node tools/run-tests.mjs deckkits/query.test.mjs
```

运营稿的 `--input` 接受上面生成的请求数据，包含口径、来源及逐季记录。路线稿限三页、3–5 站，提案移除一个内部焦点站。两类路线查询都要求 `copyFor`。按[路线示例](../pptx-nova/assets/examples/create/directed-path.json)在 `path` 中按顺序列出站点编号与名称，在 `bypass` 中填写提案绕过的站点编号。换题时先核对三页文案，再更新这两个字段。

若复用[照片实验](../tools/route-study.mjs)的结果，可传入该轮的 `--input <photos>/earth.json --assets <photos>/earth/assets_manifest.json`。照片须与清单同目录，符合 `route.subject` 的来源、尺寸、许可及哈希约束。若清单提供 `source.credit`，任务署名须与之相符。没有锚点时保留全图。普通场景页未注册这个试验槽。

## 本轮结果

2026-12-26，`m41-aAFHqK/02`，Node 24.23.0、xdoc 0.39.0 (81b2710a)，固定字段日期 2026-12-26。三个查询和一份已有照片输入通过实机检查。两次路线查询的 PPTX 摘要相同，合计三份不同样稿、12 页。vision 高、中、低均为零。运营稿第 4 页的两图单位保留，局部路线的焦点与全貌一致。照片试装中第 1 页保留全图，第 2 页四边各裁 14%。

保留路线稿的重复构图提示及运营稿部分 Inter 字符回退到 Arial Unicode MS 的记录。每次运行的 `study.json`、`design-readback.json` 和视觉证据清单记录实机环境和检查范围。未验证 PowerPoint 宿主行为。M4.2 再用相同事实检验 Clear Impact 和 Editorial Photo，之后才能判断可迁移范围。

本轮新增 7 项测试，含实机生成与样例哈希核验。统一回归 1,554 项通过，13 项条件跳过，零失败。smoke 与 strict public audit 通过。复测[两条固定选型输入](design-roadmap.md#为什么在-m4-前做)，宽泛需求下 Paper Scholar、Sky Compass、Teal Journal 仍同得 440 分，显式场景下 Sky Compass 仍以 520 分居首。
