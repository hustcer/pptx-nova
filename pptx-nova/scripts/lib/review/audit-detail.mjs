// Only callers that consume the full on-disk manifest can shorten stdout.
export function auditDetailModes(action) {
  const values = action?.options?.find((option) => option.name === 'detail')?.enum
  return ['summary', 'issues', 'full'].filter(
    (mode) => Array.isArray(values) && values.includes(mode),
  )
}

export function auditReceiptArgs(modes) {
  return modes?.includes('summary') ? ['--detail', 'summary'] : []
}
