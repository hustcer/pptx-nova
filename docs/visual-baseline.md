# P2-0 / P2-1 首轮测量与对照

2026-12-28 · [实施计划](visual-improve.md#p2-0--先测量标准入口) · 开发题，未计入十二题盲评。

**先区分两只计时器。** 固定输入后，15 页园林首稿从启动标准 Create 到得到待审候选的 P50 为 7.277 秒。它没有包含创作、搜图或审稿。6 页渡口题有一次从预备材料到交付的整段改稿，共 54.345 秒，其中复核与发布占 42.415 秒。后者值得拆开观察，单次样本不足以推断一般瓶颈。两项均不用于判断 15 页自由短题是否达到 240 秒目标。

## P2-0 首轮记录

共 15 次。Darwin arm64、Node.js v24.23.0、Editorial Photo、Express、`XDOC_FIELD_DATE=2026-12-28`。xdoc 同为 0.50.0，表中列出构建号。字体清单 SHA-256 为 `6c756971b5ad33d7fac83c1ddc4c708922fc7c7512bf4b403e61db08eba5ca2b`。会话由 Codex GPT-6 操作，回放不调用模型。每组按记录顺序列毫秒，分位数用最近秩，含失败。每组至多三次，P90 即最大值，不能据此估算稳定的尾延迟。

| 范围与题目              | 构建号   | 成功 / 次数 | 全部耗时（ms）   | P50   | P90   | 最慢         |
| ----------------------- | -------- | ----------- | ---------------- | ----- | ----- | ------------ |
| 会话 · 单页仅指定文字   | e6e1f7db | 0/1         | 25328            | 25328 | 25328 | #1 试装中止  |
| 会话 · 单页仅指定文字   | 821cf337 | 0/1         | 13673            | 13673 | 13673 | #1 复核退回  |
| 会话 · 单页允许标准页码 | 821cf337 | 3/3         | 4499、4502、7838 | 4502  | 7838  | #3 复核 6045 |
| 会话 · 6 页渡口 A 改 B  | e6e1f7db | 1/1         | 54345            | 54345 | 54345 | #1 重建一次  |
| 回放 · 15 页园林首稿    | e6e1f7db | 3/3         | 7277、8427、6905 | 7277  | 8427  | #2 渲染 5267 |
| 回放 · 6 页渡口 A       | e6e1f7db | 3/3         | 2347、2276、2131 | 2276  | 2347  | #1 渲染 970  |
| 回放 · 6 页渡口 B       | e6e1f7db | 3/3         | 2369、2483、2398 | 2398  | 2483  | #2 渲染 886  |

- **单页原生。** 指定标题 “Hold the gate.”、标签 “FERRY DRILL” 和正文 “Wait for the deck officer to signal before boarding.”。第一次试装时发现启动后的 xdoc 构建号变化，未构建。固定新二进制后，第二次通过机器检查，右上角多出的 01 违反仅限指定文字的约束，退回。保留两次失败。允许标准页码是独立题目，用固定规划模板、内容和审稿参照，逐次试装、核对 PNG 和发布，耗时不代表从空白创作。
- **渡口原生。** [固定材料](../tools/tests/fixtures/create-decisions.mjs)的两版提前备好。回放交错执行 A1、B1、B2、A2、A3、B3。另一次会话从 A 概览发现查值问题，记录原因，重建 B，逐页检查六张原图，比较套件样张，按标准 Create 发布。两次完整构建和渲染。各次会话均无人工干预。
- **照片检索路径。** [15 页园林题](visual-improve.md#哪些投入最值得优先验证)使用留存的第一版输入、照片清单和动画编排，素材池指纹 `fb3d256f3beca391152def88e3db3a62a65e01241d6460e1459b2ce216087a99`。首稿提示第 6–9、11–13 页连续分栏，与历史终稿不同。本轮只重放本地材料。图片生成、在线检索和两道短题从空目录开始的独立重复创作仍缺样本。

| 会话        | 规划  | 选材 | 试装 | Create | 其中写入 / 渲染  | 复核  | 发布     | 改稿准备 |
| ----------- | ----- | ---- | ---- | ------ | ---------------- | ----- | -------- | -------- |
| 版本变动    | 15556 | 188  | 9584 | —      | —                | —     | —        | —        |
| 多余页码    | 41    | 200  | 148  | 1440   | 24.66 / 348.04   | 11844 | —        | —        |
| 页码允许 #1 | 45    | 167  | 137  | 1275   | 23.74 / 210.47   | 2701  | 174      | —        |
| 页码允许 #2 | 42    | 162  | 140  | 1297   | 24.05 / 208.08   | 2682  | 179      | —        |
| 页码允许 #3 | 43    | 160  | 139  | 1276   | 23.96 / 208.17   | 6045  | 175      | —        |
| 渡口改稿    | 194   | 6191 | 152  | 5120   | 266.56 / 1950.50 | 42415 | 计入复核 | 273      |

单位为毫秒。各段含工具切换与等待，原生选材段含输入准备。渡口从标记重试到第二次构建结束共 2964 毫秒，含改稿准备和第二次 Create。不要把重试、写入和渲染重复计入总时长。

**复现检查，单独分组。** 在 821cf337 上按下文命令复跑，确认 A、B 的内容和锁文件与首轮逐字节相同。A 三次 2133、2291、2189 毫秒，P50 为 2189，P90 为 2291，最慢 #2。B 三次 2359、2381、2397 毫秒，P50 为 2381，P90 为 2397，最慢 #3。两组均 3/3 得到候选。两个构建号下各版候选的 SHA-256 均与本版首轮一致，B 与实际交付文件也一致。早先调试复现命令时，输入文件多了末尾换行，保留该次运行但未合并统计。

## P2-1 同文案对照

渡口调度员需要先找高峰，再按班次查等待时间。固定六页、日期、文案、班次、四组数值和套件。A 六页均为原生柱图，B 把末三页换成原生表格。列名和分类拆成表头和单元格，未增加结论提示。

1. **保留第 1–3 页。** 同一 0–25 分钟纵轴，同一 A–D 顺序，峰值 20 分钟从 B 移至 C、再到 A。三页的 A/B 对应 PNG 逐字节相同。连续构图让人能沿同一参照比较。
2. **放弃路线图，重做第 4–6 页。** 路线只交代顺序。第四页柱顶落在 16 与 18 之间，还要估读。三页改用班次、时间、分钟列直接查到 B 07:20 为 17、C 07:35 为 11、D 07:50 为 16。表格也连续三页，保留理由是行序与单位一致。
3. **复查边界。** 原先 1–6 的连续柱图变为 1–3 和 4–6 两段。逐页记录峰值或目标行，回看第 3、4 页，确认比较轴在切换阅读任务时结束。识别规则依据原生对象与布局特征，仍需查看缩略图和实际页面。

**计时预试。** 另备两套随机数据，每套均生成 A/B 同内容的六页候选。一次 Agent 阅读按 AB 交替，仅展示每道题的一个版本，不预看答案。首次启动因图片路径拼接错误中止，未展示题图或作答，另留记录。下表按题序列出完成的一次。计时含图片打开、工具调用和推理。

| 版本   | 题号    | 回答（分钟） | 正确 | 各次耗时（ms）   | 正确回答中位数 |
| ------ | ------- | ------------ | ---- | ---------------- | -------------- |
| A 柱图 | 1、3、5 | 19、18、19   | 3/3  | 2971、2163、2459 | 2459           |
| B 表格 | 2、4、6 | 9、7、7      | 3/3  | 2484、2389、4020 | 2484           |

没有观察到正确率差异或表格提速。一次 Agent 预试中每题仅测一臂，题目难度、工具延迟和顺序均可能影响结果。下一轮让独立读者按 AB / BA 平衡分配，同一题在两组都出现，每人只看一次。真人与 Agent 分报，不据此上调视觉分数。

## 复现和扩样

### 先重放两份固定输入

在仓库根目录运行。以下示例使用 Bash 或 Zsh、Node.js 和本机的 Fontconfig，字体指纹也可由实验方提供。每次换新目录，保留失败的运行。先固定 PATH 中的 xdoc，或将 `XDOC_TEST_BIN` 设为选定的可执行文件路径。计时和读图工具均使用该路径。手动发布时给 Create 传入相同的 `--xdoc-bin`。

```bash
mkdir -p .tmp
export STUDY=$(mktemp -d .tmp/visual-study-XXXXXXXX)
export XDOC_FIELD_DATE=2026-12-28
export FONT_HASH=$(fc-list | LC_ALL=C sort | shasum -a 256 | cut -d ' ' -f 1)
node --input-type=module <<'JS'
import { writeFileSync } from 'node:fs'
import { brief, dispatch } from './tools/tests/fixtures/create-decisions.mjs'
for (const arm of ['A','B']) {
  const { content, lock } = dispatch(arm)
  const protocol = {
    scope:'replay', mode:'express', deckkit:lock.deckkit.id, model:'fixed-input-no-model',
    arm, brief, route:'native', assetPool:'none', pages:content.slides.length,
    fieldDate:process.env.XDOC_FIELD_DATE, fontFingerprint:process.env.FONT_HASH
  }
  for (const [name, value] of Object.entries({content, lock, protocol}))
    writeFileSync(process.env.STUDY+'/'+arm+'-'+name+'.json', JSON.stringify(value,null,2), {flag:'wx'})
}
JS
for visit in A1 B1 B2 A2 A3 B3; do
  prefix="$STUDY/${visit%?}"
  node tools/create-baseline.mjs start "$STUDY/$visit" "$prefix-protocol.json" || break
  node tools/create-baseline.mjs build "$STUDY/$visit" "$prefix-content.json" "$prefix-lock.json"
  node tools/create-baseline.mjs finish "$STUDY/$visit" || break
done
node tools/create-baseline.mjs report "$STUDY"/{A1,B1,B2,A2,A3,B3}
```

### 再测标准会话

[计时工具](../tools/create-baseline.mjs)只观察标准流程。协议沿用上例，改用 `scope: "session"` 和实际题目、模型、页数、素材池指纹、分组名。未指定套件填 `deckkit: "auto"`。素材路径在 `native`、`photo-search`、`generated`、`mixed` 中选一。模型、字体与素材池靠实验方固定并声明，工具记录 Node.js、平台和 xdoc 版本，构建前检查运行时。回放还按输入文件散列分组。

1. 收到题目时用 `start DIR protocol.json` 启动规划计时。切换工作时执行 `mark DIR assets`、`mark DIR trial`。人工介入用 `mark DIR intervention "原因"`，结束后标回实际阶段。
2. 用 `build DIR content.json deck_lock.json` 运行标准 Create，按需传入 `--assets`、`--choreography`、`--proof-source`。构建成功自动进入复核。检查 `DIR/attempt-1/visual-evidence/review.html` 和逐页 PNG，照常填写[设计审查](../pptx-nova/references/create/design-quality.md)。改稿先 `mark DIR retry "原因"`，保存新输入，重建到下一编号。失败尝试保留在同一会话内。
3. 发布前 `mark DIR publish`，沿用同一日期、输入参数、`--run-dir DIR/attempt-N`、`--output DIR/attempt-N.pptx` 和实际审查记录执行标准 Create 的 `--finalize`。用 `finish DIR` 核对交付状态和文件散列。未发布候选不会计成交付。中止时用 `finish DIR "原因"`，若 Create 已报错可直接 `finish DIR` 保留其报错阶段。
4. `report DIR [DIR...]` 一并传入所有成功和失败目录。报告保留原始样本、分组协议、全样本和成功子集统计。`patches` 计补丁生成次数，`builds` 只计写入检查通过且产出非空 PPTX 的次数，后续复核失败仍保留该次构建。

每次回放只尝试一次构建。输入文件缺失、版本变化等启动前错误单列为 `observer-preflight`，耗时仅计失败检查。若构建进程中断，确认它已退出后使用 `finish DIR "中断原因"`，耗时计至手工结案，未取到阶段报告的尝试无法确认写入和渲染次数。

### 计时读图

[读图工具](../tools/create-reading.mjs)在固定字段日期下运行 `prepare FRESH_DIR`，保存两个数据块的配对输入、候选和答案。参与者只看题目和编号图片。主持人运行 `start DIR r1 human AB`，再交替调用 `next DIR r1` 和 `answer DIR r1 数字` 六次，最后 `score DIR r1`。另一位读者用新编号和 BA 顺序，复用同一目录。Agent 预试将 human 改为 agent。时钟从提供图片路径起算，到记录答案为止。保留中断场次，另报原因。不要让同一读者对已看过的题目换臂重测。
