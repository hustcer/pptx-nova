// Keep the reconciliation order separate from the running geometry. Adding the
// opening before summing the drivers can change the result at mixed scales.
export function bridgeSteps({ openingLabel, opening, drivers, closingLabel, closing }) {
  const expected = opening + drivers.reduce((sum, driver) => sum + driver.value, 0)
  if (!(Math.abs(expected - closing) <= 1e-8 * Math.max(1, Math.abs(expected), Math.abs(closing))))
    throw Error('Bridge opening + drivers must equal closing')
  const steps = [{ label: openingLabel, value: opening, from: 0, to: opening }]
  let total = opening
  for (const { label, value } of drivers) {
    const from = total
    total += value
    steps.push({ label, value, from, to: total })
  }
  steps.push({ label: closingLabel, value: closing, from: 0, to: closing })
  return steps
}
