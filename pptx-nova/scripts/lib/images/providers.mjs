import { homedir } from 'node:os'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { contract, ensure, json, version, required, checkId, regular, fields } from './common.mjs'

import { checkDimensions } from './raster.mjs'
import { catalog, certification, capabilityId } from './provider-catalog.mjs'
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
            ark: { type: 'seedream', model: '', apiKeyEnv: 'ARK_API_KEY', sizes: [] },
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
  if (config.mode === 'auto') {
    const allowed = config.allowExternal && config.budget?.maxRequests && config.budget.maxImages
    for (const mode of config.allowedModes ?? []) {
      if (!allowed || mode === 'manual') break
      if (mode === 'host-native') {
        if (config.budget.maxCostUSD === undefined && plan.budget?.maxCostUSD === undefined)
          return routeFor({ ...config, mode }, plan)
        continue
      }
      if (
        mode === 'api' &&
        config.provider &&
        Object.hasOwn(config.providers ?? {}, config.provider)
      ) {
        // Unfinished templates are not routes. No ambient credential lookup
        // before a maintainer has verified this exact capability set.
        const info = diagnostics(config)[config.provider]
        if (!info?.autoEligible) continue
        const route = routeFor({ ...config, mode }, plan)
        if (process.env[route.apiKeyEnv]) return route
      }
    }
    return routeFor({ ...config, mode: 'manual' }, plan)
  }
  const mode = config.mode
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
  ensure(provider && Object.hasOwn(catalog, provider.type), 'Unknown provider')
  const {
    type,
    apiKeyEnv,
    sizes,
    model,
    format = provider.fixedJpeg ? 'jpeg' : 'png',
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
  for (const size of sizes) {
    checkDimensions(size)
    if (size.ratio !== undefined) {
      const [a, b] = size.ratio.split(':').map(Number)
      ensure(
        /^\d{1,4}:\d{1,4}$/.test(size.ratio) &&
          a > 0 &&
          b > 0 &&
          Math.abs((size.width * b) / (size.height * a) - 1) <= 0.02,
        'Inconsistent provider ratio and dimensions',
      )
    }
  }
  ensure(!transparent || format === 'png', 'Transparency requires configured PNG output')
  ensure(provider.fixedJpeg === undefined || type === 'seedream', 'Fixed JPEG requires Seedream')
  ensure(
    !provider.fixedJpeg || (type === 'seedream' && format === 'jpeg'),
    'Fixed JPEG only applies to Seedream JPEG',
  )
  ensure(type === 'openai-images' || quality === undefined, 'Provider quality is not configurable')
  const url = new URL(provider.baseUrl ?? catalog[type].endpoint)
  if (provider.downloadOrigins !== undefined) {
    ensure(
      type === 'seedream' && provider.downloadOrigins.length > 0,
      'Only Seedream supports URL downloads',
    )
    for (const origin of provider.downloadOrigins) {
      const u = new URL(origin)
      ensure(
        u.origin === origin &&
          (u.protocol === 'https:' ||
            (u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.origin === url.origin)),
        'Unsafe download origin',
      )
    }
  }
  ensure(
    !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')),
    'Unsafe provider URL',
  )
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
    ...(type === 'seedream'
      ? { fixedJpeg: !!provider.fixedJpeg, downloadOrigins: provider.downloadOrigins }
      : {}),
    baseUrl: url.href.replace(/\/$/, ''),
    budget,
    sizes,
    format,
    transparent,
    quality,
    maxMicrosPerRequest,
  }
}

export function diagnostics(config) {
  return Object.fromEntries(
    Object.entries(config.providers ?? {}).map(([name, p]) => {
      const adapter = catalog[p.type]
      const base = {
        type: p.type,
        model: p.model,
        verification: 'simulated',
        lastSimulation: adapter.lastSimulation,
        autoEligible: false,
        verifiedOn: null,
      }
      try {
        // Validate protocol options independently of whether the user permits submission.
        const route = routeFor({
          ...config,
          provider: name,
          mode: 'api',
          allowExternal: true,
          budget: { ...config.budget, maxImages: 1, maxRequests: 1 },
        })
        const proof = certification(route)
        return [
          name,
          {
            ...base,
            configured: true,
            endpointOrigin: new URL(route.baseUrl).origin,
            customEndpoint: route.baseUrl !== adapter.endpoint,
            capabilityId: capabilityId(route),
            autoEligible: !!proof,
            verification: proof ? 'live' : 'simulated',
            verifiedOn: proof?.date ?? null,
            sizes: route.sizes,
            format: route.format,
            transparent: route.transparent,
            references: route.referencePolicy?.allowReferenceUpload
              ? (route.referencePolicy.roles ?? [])
              : [],
            transport: route.downloadOrigins ? 'url' : 'inline',
            costBound: !!route.maxMicrosPerRequest,
          },
        ]
      } catch {
        return [
          name,
          {
            ...base,
            configured: false,
            hint: 'Check model, key variable, sizes, endpoint, format and cost bound.',
          },
        ]
      }
    }),
  )
}
export function prepare(request, key, images = []) {
  const { type, model, prompt, background, format, size, quality } = request
  const google = type === 'gemini'
  if (type === 'seedream') {
    const refs = images.map(
      (image) => 'data:image/' + image.format + ';base64,' + image.bytes.toString('base64'),
    )
    return {
      url: request.endpoint + '/images/generations',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model,
        prompt,
        size: size.width + 'x' + size.height,
        sequential_image_generation: 'disabled',
        response_format: request.downloadOrigins ? 'url' : 'b64_json',
        output_format: request.fixedJpeg ? undefined : format,
        background: request.fixedJpeg || background === 'auto' ? undefined : background,
        image: refs.length === 1 ? refs[0] : refs.length ? refs : undefined,
      }),
    }
  }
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

async function bounded(response, max) {
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    ensure(length <= max, 'Provider response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function download(request, value, signal) {
  ensure(typeof value === 'string' && value.length <= 16384, 'Missing download URL')
  const url = new URL(value)
  ensure(
    (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username &&
      !url.password &&
      !url.hash &&
      request.downloadOrigins.includes(url.origin),
    'Download origin not allowed',
  )
  // Never forward the API headers or follow redirects, including same-origin ones.
  const response = await fetch(url, { redirect: 'error', credentials: 'omit', signal })
  if (
    response.status !== 200 ||
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'image/' + request.format
  ) {
    await response.body?.cancel()
    throw Error('Invalid image download')
  }
  return bounded(response, 16 * 1024 ** 2)
}

export async function generate(request, key, inputs, beforeDownload) {
  const { url, headers, body } = prepare(request, key, inputs)
  const signal = AbortSignal.timeout(180000)
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
    redirect: 'error',
    signal,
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
    let quota = false
    if (status === 429) {
      try {
        const error = JSON.parse(await bounded(response, 65536)).error
        quota = [error?.code, error?.type].some((c) =>
          ['insufficient_quota', 'billing_hard_limit_reached', 'QuotaExceeded'].includes(c),
        )
      } catch {
        /* Plain or empty throttle responses still honor Retry-After. */
      }
    } else await response.body?.cancel()
    return { status, retryMs, quota }
  }
  const data = JSON.parse(await bounded(response, 24 * 1024 ** 2))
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
        /^(?:(?:total|input|output)(?:_tokens|_tokens_count)|generated_images|input_images)$/.test(
          k,
        ) &&
        Number.isSafeInteger(v) &&
        v >= 0,
    ),
  )
  const id = response.headers.get('x-request-id') ?? response.headers.get('x-tt-logid') ?? data.id
  const result = {
    status,
    usage,
    remoteId: typeof id === 'string' && /^[\w-]{1,160}$/.test(id) && id !== key ? id : null,
    bytes: null,
  }
  if (
    data.error ||
    (!google && data.data?.[0]?.error) ||
    images.length !== 1 ||
    (request.type === 'seedream' &&
      usage.generated_images !== undefined &&
      usage.generated_images !== 1)
  )
    return result
  const encoded = images[0]
  if (request.type === 'seedream' && request.downloadOrigins) {
    beforeDownload?.({ httpStatus: status, remoteId: result.remoteId, usage })
    try {
      ensure(encoded === undefined, 'Ambiguous response')
      result.bytes = await download(request, data.data[0].url, signal)
    } catch {
      result.failure = 'Image download failed or disallowed'
    }
  } else if (
    typeof encoded === 'string' &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(encoded) &&
    !data.data?.[0]?.url
  ) {
    result.bytes = Buffer.from(encoded, 'base64')
  }
  return result
}
