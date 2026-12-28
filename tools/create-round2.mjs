// Run one cold authoring session. Keep the raw CLI event stream private to the run.
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  realpathSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, delimiter, join, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

const repo = fileURLToPath(new URL('../', import.meta.url))
const observer = join(repo, 'tools/create-baseline.mjs')
const skill = join(repo, 'pptx-nova')
const workflow = process.env.NOVA_STUDY_FLOW ?? 'express'
if (!['control', 'inline', 'express'].includes(workflow))
  throw Error('NOVA_STUDY_FLOW must be control, inline or express')
const fixture = JSON.parse(readFileSync(join(repo, 'tools/tests/fixtures/create-round2.json')))
const [output, name, pool] = process.argv.slice(2)
const group = name?.match(/^(photo|ink|sales|rag)(?:[1-9]|10)$/)?.[1]
if (!output || !group || (group === 'photo' && !pool))
  throw Error('Expected ROOT (photo|ink|sales|rag)1..10 [PHOTO_ROOT]')
const dir = resolve(output, name)
const cwd = join(dir, 'work')
const model = 'gpt-6.3-astra'
const fieldDate = '2026-12-28'
const env = { ...process.env, XDOC_FIELD_DATE: fieldDate, DISABLE_AUTOUPDATER: '1' }
const hash = (data) => createHash('sha256').update(data).digest('hex')
// HEAD alone cannot identify an uncommitted candidate or an isolated snapshot.
const skillDigest = () =>
  hash(
    JSON.stringify(
      readdirSync(skill, { recursive: true })
        .filter(
          (file) =>
            !file.split(sep).some((name) => name.startsWith('.') || name === 'node_modules') &&
            statSync(join(skill, file)).isFile(),
        )
        .sort()
        .map((file) => [file.split(sep).join('/'), hash(readFileSync(join(skill, file)))]),
    ),
  )
const run = (cmd, args) => execFileSync(cmd, args, { env, encoding: 'utf8' }).trim()
const save = (path, value) =>
  writeFileSync(join(dir, path), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
const node = realpathSync(process.execPath)
const xdoc = realpathSync(process.env.XDOC_TEST_BIN || run('/usr/bin/which', ['xdoc']))
env.XDOC_TEST_BIN = xdoc
env.PATH = [dirname(node), dirname(xdoc), env.PATH].join(delimiter)
const observe = (...args) => run(process.execPath, [observer, ...args])
const session = join(cwd, 'measure')
const fontFingerprint = hash(
  run('fc-list', [])
    .split('\n')
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .join('\n') + '\n',
)
mkdirSync(dir)
mkdirSync(cwd)
let assetPool = 'none'
let source = ''
if (group === 'photo') {
  mkdirSync(join(dir, 'assets'))
  for (const { path, sha256 } of fixture.photos) {
    const file = resolve(pool, path)
    if (hash(readFileSync(file)) !== sha256) throw Error('Photo mismatch ' + path)
    copyFileSync(file, join(dir, path))
  }
  save('pool.json', fixture.photos)
  assetPool = hash(readFileSync(join(dir, 'pool.json')))
  source =
    '仅使用 ../pool.json 所列本地摄影素材，路径相对于该清单。按需复制到工作目录并保留归属信息。'
}
if (group === 'sales') {
  writeFileSync(join(dir, 'sales.csv'), fixture.csv)
  assetPool = hash(fixture.csv)
  source = '数据路径为 ../sales.csv。'
}
const protocol = {
  ...fixture.briefs[group],
  scope: 'session',
  mode: 'express',
  deckkit: 'auto',
  route: group === 'photo' ? 'photo-search' : 'native',
  arm: group,
  model,
  fieldDate,
  assetPool,
  fontFingerprint,
  workflow,
  skillSha256: skillDigest(),
  xdocSha256: hash(readFileSync(xdoc)),
}
save('protocol.json', protocol)
const express = join(skill, 'scripts/cli/create/express.mjs')
const inline = workflow !== 'express'
if (!inline) {
  // Each login shell may reset PATH. Export only known paths and non-secret constants.
  const vars = {
    NODE: node,
    K: skill,
    M: observer,
    E: express,
    XDOC_TEST_BIN: xdoc,
    XDOC_FIELD_DATE: fieldDate,
    DISABLE_AUTOUPDATER: '1',
  }
  const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'"
  const lines = Object.entries(vars).map(([key, value]) => 'export ' + key + '=' + quote(value))
  lines.push('export PATH=' + quote([dirname(node), dirname(xdoc)].join(delimiter)) + ':"$PATH"')
  writeFileSync(join(dir, 'runtime.env'), lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
}
const environment = inline
  ? `所有子 Shell 先执行 export PATH="${dirname(node)}:${dirname(xdoc)}:$PATH" XDOC_TEST_BIN="${xdoc}"，所有命令固定 XDOC_FIELD_DATE=${fieldDate}。`
  : '每个 Shell 先执行 . ../runtime.env 即可恢复固定环境，已提供 $NODE、技能根 $K、观察器 $M、Express 入口 $E、PATH、XDOC_TEST_BIN 和日期。直接用变量，勿重写路径。'
const instructions = `使用 ${join(repo, 'pptx-nova/SKILL.md')} 的标准 Create Express。只写当前目录，只读当前任务素材、该技能和下述计时工具，独立从零创作，不读取历史成果、其他任务或测试，不委派，不联网。${environment}${source}`
const bindings = inline ? `每次 Shell 使用 NODE="${node}"，M="${observer}"，E="${express}"。` : ''
const procedure =
  workflow === 'control'
    ? `测量要求：已在当前目录启动 measure 计时，初始 planning。用 "${node}" "${observer}" mark measure assets 标记开始选材或准备内容，mark measure trial 标记开始试装（按实际阶段切换）。首次及后续完整构建均用 "${node}" "${observer}" build measure content.json deck_lock.json [--assets 路径] [--choreography 路径] [--proof-source 路径] 调用标准 Create（自动进入 review，目录 measure/attempt-N，输出 measure/attempt-N.pptx，N 从 1 开始）。重试前 mark measure retry "具体原因"，保留每次输入。按技能逐页看图审查，发布前 mark measure publish，然后直接用技能 scripts/cli/create/run.mjs 原参数 --xdoc-bin "${xdoc}" --run-dir measure/attempt-N --output measure/attempt-N.pptx --finalize --visual-review 路径 发布。文件名有要求时另复制一份。失败如实说明。外层负责 finish，不自行关闭计时。`
    : `测量要求：已启动 measure 计时。${bindings}开始选材或准备内容执行 "$NODE" "$M" mark measure assets，开始试装 mark measure trial。按 create-express.md 的 Express commands 合并准备，用 "$NODE" "$E" guide --deckkit ID [--types 类型,类型] 获取必要字段，先核对整稿布局组要求。页面只有一张原生表或一张原生图表时，可在大纲 objects 条目写 target:"unique" 绑定实际名称。以一次脚本编写大纲、锁、内容，proves 独立写可见证据，不能照抄正文。使用 "$NODE" "$E" prepare --draft draft.json --dir prep1 [--assets 路径] [--choreography 路径]。摄影稿跨槽复用照片时在每页 imageSlots 绑定同一 ID，新建清单不限定单一 slotId。摄影稿与中文数据稿按指南首次 prepare 加 --pages auto --xdoc-bin "$XDOC_TEST_BIN"，数据稿动笔前读 numericReview。摄影稿在首次整稿前按 cropChecks 对照 preview.pages 的实际 PNG 和图注、正文，集中修正裁切后不可见的细节，保留必需证据。精确值、日期、单位放在原生图表、表格或大标题，小字副标题、旁注和行动项用简短定性说明，不重复阿拉伯数字。试排退回时看标记页、possibleFields 和 relatedNumericFields，按字段直接改 content 并同步大纲，一次修齐同类问题，只试排受影响的代表页。整稿前检查 copyChecks，集中处理单字末行、同页重复结语或图注，保留必要标识。转场 slide 从 0 起。动效名未知时先看 static.patch.json 再补齐，保留动效要求。首次及后续完整构建用 "$NODE" "$M" build measure prep1/content.json prep1/deck_lock.json [--assets 路径] [--choreography 路径] [--proof-source 路径]，自动进入 review。重试前 mark measure retry "具体原因"，集中修订，保留每次输入并换新 prep 目录，可加 --pages 2,5 局部试排。可并行逐页查看全部原始 PNG，按技能完成复核后填完 measure/attempt-N/express-review.json 的副本，mark measure publish，然后 "$NODE" "$E" finish --dir measure/attempt-N --output measure/attempt-N.pptx --review completed.json --xdoc-bin "$XDOC_TEST_BIN"。N 为从 1 开始的实际尝试序号。文件名有要求时另复制一份。失败如实说明。外层负责 finish，不自行关闭计时。`
const args = [
  'exec',
  '--ephemeral',
  '--no-read-memories',
  '--no-subagents',
  '--skip-git-repo-check',
  '--json',
  '-s',
  'workspace-write',
  '-m',
  model,
  '--effort',
  'low',
  '-c',
  'developer_instructions=' + JSON.stringify(instructions + '\n' + procedure),
  protocol.brief,
]
save('launch.json', {
  workflow,
  args,
  cli: run('codex', ['--version']),
  commit: run('git', ['-C', repo, 'rev-parse', 'HEAD']),
  xdoc: protocol.xdocSha256,
  executables: { node, xdoc },
})
observe('start', session, join(dir, 'protocol.json'))
const started = Date.now()
const child = spawn('codex', args, {
  cwd,
  env,
  stdio: ['ignore', 'pipe', openSync(join(dir, 'stderr.log'), 'wx', 0o600)],
})
const done = once(child, 'close')
const events = openSync(join(dir, 'events.jsonl'), 'wx', 0o600)
for await (const line of createInterface({ input: child.stdout })) {
  writeFileSync(events, JSON.stringify({ at: Date.now(), line }) + '\n')
}
const [code, signal] = await done
const ended = Date.now()
save('exit.json', { started, ended, code, signal })
const state = JSON.parse(readFileSync(join(session, 'session.json')))
const reason =
  skillDigest() !== protocol.skillSha256 || hash(readFileSync(xdoc)) !== protocol.xdocSha256
    ? ['Skill or xdoc bytes changed during the session']
    : code !== 0
      ? ['CLI exit ' + (signal ?? code)]
      : !state.attempts.length || state.events.at(-1).stage === 'build'
        ? ['No completed standard Create']
        : []
if (!state.finished) observe('finish', session, ...reason)
console.log(name, ended - started, JSON.parse(readFileSync(join(session, 'session.json'))).finished)
