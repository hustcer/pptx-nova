import { homedir } from 'node:os'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { contract, ensure, json, version, required, checkId, regular, fields } from './common.mjs'

const defaults = {
  'openai-images': 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
}
export const defaultConfig = join(homedir(), '.config/pptx-nova/images.json')
export function configure(path = defaultConfig, init = false) {
  if (init) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    writeFileSync(
      path,
      JSON.stringify(
        {
          schemaVersion: version('config'),
          mode: 'manual',
          providers: {
            studio: { type: 'openai-images', model: '', apiKeyEnv: 'OPENAI_API_KEY', sizes: [] },
            google: { type: 'gemini', model: '', apiKeyEnv: 'GEMINI_API_KEY', sizes: [] },
          },
          budget: { maxImages: 4, maxRequests: 6, maxRetriesPerImage: 1, maxConcurrency: 2 },
        },
        null,
        2,
      ) + '\n',
      { flag: 'wx', mode: 0o600 },
    )
  }
  if (path === defaultConfig && !existsSync(path)) return { mode: 'manual' }
  const config = contract('config', json(regular(path)))
  ensure(config.schemaVersion === version('config'), 'Invalid image config')
  return config
}

export function routeFor(config, plan = {}) {
  const mode =
    config.mode === 'auto'
      ? ((config.allowedModes ?? []).find((m) => ['host-native', 'manual'].includes(m)) ?? 'manual')
      : config.mode
  ensure(['api', 'manual', 'host-native'].includes(mode), 'Unsupported image mode')
  const budget = {
    maxImages: 8,
    maxRequests: 12,
    maxRetriesPerImage: 2,
    maxConcurrency: 2,
    ...config.budget,
  }
  if (mode === 'api')
    ensure(
      config.allowExternal === true && config.budget?.maxRequests && config.budget.maxImages,
      'Explicit external permission and budget required',
    )
  const names = 'maxRequests maxImages maxRetriesPerImage maxConcurrency maxCostUSD'
  fields(budget, names)
  fields(plan.budget ?? {}, names)
  for (const [k, v] of Object.entries(plan.budget ?? {})) {
    ensure(v <= (budget[k] ?? Infinity), 'Plan cannot raise budget')
    budget[k] = v
  }
  for (const [k, v] of Object.entries(budget))
    ensure(
      k === 'maxCostUSD'
        ? Number.isSafeInteger(Math.round(v * 1e6)) && Math.round(v * 1e6) / 1e6 === v && v >= 0
        : Number.isSafeInteger(v) && v >= 0,
      'Invalid ' + k,
    )
  ensure(budget.maxConcurrency >= 1 && budget.maxConcurrency <= 16, 'Invalid concurrency')
  const policy = { studio: config.studio, mediaBudget: config.mediaBudget }
  if (mode === 'manual') return { mode, budget, ...policy }
  if (mode === 'host-native') {
    ensure(
      config.allowExternal === true &&
        config.budget?.maxRequests &&
        config.budget.maxImages &&
        budget.maxCostUSD === undefined,
      'Host tool requires explicit permission and count budget',
    )
    return { mode, budget, ...policy, referencePolicy: config.hostPolicy }
  }
  const provider = config.providers?.[checkId(config.provider)]
  ensure(provider && Object.hasOwn(defaults, provider.type), 'Unknown provider')
  const {
    type,
    apiKeyEnv,
    sizes,
    model,
    format = 'png',
    transparent = false,
    quality,
    maxMicrosPerRequest,
  } = provider
  required(model, 'model')
  ensure(
    /^[A-Z][A-Z0-9_]+$/.test(apiKeyEnv) &&
      Array.isArray(sizes) &&
      sizes.length &&
      ['png', 'jpeg'].includes(format),
    'Configure credential variable, verified sizes and image format',
  )
  ensure(
    budget.maxCostUSD === undefined ||
      (Number.isSafeInteger(maxMicrosPerRequest) && maxMicrosPerRequest > 0),
    'Strict budget requires verified maximum request cost in USD micros',
  )
  const url = new URL(provider.baseUrl ?? defaults[type])
  ensure(
    !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')),
    'Unsafe provider URL',
  )
  if (type === 'gemini') ensure(quality === undefined, 'Gemini quality is not configurable')
  if (type === 'gemini')
    for (const s of sizes)
      ensure(
        /^\d+:\d+$/.test(s.ratio) && s.ratio.split(':').every((n) => Number(n) > 0) && s.tier,
        'Gemini requires ratio and size tier',
      )
  return {
    mode,
    type,
    apiKeyEnv,
    model,
    ...policy,
    referencePolicy: provider.referencePolicy,
    baseUrl: url.href.replace(/\/$/, ''),
    budget,
    sizes,
    format,
    transparent,
    quality,
    maxMicrosPerRequest,
  }
}

export function prepare(request, key, images = []) {
  const { type, model, prompt, background, format, size, quality } = request
  const google = type === 'gemini'
  if (!google && images.length) {
    const body = new FormData()
    for (const [name, value] of Object.entries({
      model,
      prompt,
      size: size.width + 'x' + size.height,
      n: 1,
      output_format: format,
      quality,
      background,
    }))
      if (value !== undefined) body.set(name, String(value))
    for (const [i, image] of images.entries())
      body.append(
        'image[]',
        new Blob([image.bytes], { type: 'image/' + image.format }),
        'ref-' + i + '.' + image.format,
      )
    return {
      url: request.endpoint + '/images/edits',
      headers: { authorization: 'Bearer ' + key },
      body,
    }
  }
  return {
    url: request.endpoint + (google ? '/interactions' : '/images/generations'),
    headers: {
      'content-type': 'application/json',
      ...(google
        ? { 'x-goog-api-key': key, 'Api-Revision': '2026-05-20' }
        : { authorization: 'Bearer ' + key }),
    },
    body: JSON.stringify(
      google
        ? {
            model,
            input: [
              { type: 'text', text: prompt },
              ...images.map((image) => ({
                type: 'image',
                mime_type: 'image/' + image.format,
                data: image.bytes.toString('base64'),
              })),
            ],
            response_format: {
              type: 'image',
              background,
              mime_type: 'image/' + format,
              aspect_ratio: size.ratio,
              image_size: size.tier,
            },
          }
        : {
            model,
            prompt,
            size: size.width + 'x' + size.height,
            n: 1,
            output_format: format,
            quality,
            background,
          },
    ),
  }
}

export async function generate(request, key, inputs) {
  const { url, headers, body } = prepare(request, key, inputs)
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(180000),
  })
  const status = response.status
  if (!response.ok) {
    const retry = response.headers.get('retry-after')
    const retryMs =
      retry === null
        ? 0
        : /^\d+$/.test(retry)
          ? Math.min(8e15, Number(retry) * 1000)
          : Math.max(0, Date.parse(retry) - Date.now()) || 0
    await response.body?.cancel()
    return { status, retryMs }
  }
  let length = 0
  const chunks = []
  for await (const chunk of response.body) {
    length += chunk.length
    ensure(length <= 24 * 1024 ** 2, 'Provider response too large')
    chunks.push(chunk)
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const google = request.type === 'gemini'
  const images = google
    ? (data.steps ?? [])
        .filter((s) => s.type === 'model_output')
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === 'image')
        .map((c) => c.data)
    : (data.data ?? []).map((c) => c.b64_json)
  const usage = Object.fromEntries(
    Object.entries(data.usage ?? {}).filter(
      ([k, v]) =>
        /^(total|input|output)(_tokens|_tokens_count)$/.test(k) && Number.isSafeInteger(v),
    ),
  )
  const id = response.headers.get('x-request-id') ?? data.id
  const encoded = images[0]
  return {
    status,
    usage,
    remoteId: typeof id === 'string' && /^[\w-]{1,160}$/.test(id) ? id : null,
    bytes:
      images.length === 1 && typeof encoded === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
        ? Buffer.from(encoded, 'base64')
        : null,
  }
}
