// The transfer study and the optional selector exercise the same target plans.
import { fitCapability } from '../../pptx-nova/scripts/lib/deckkits/capability-fit.mjs'
import { queryDeckkit } from './deckkit-query.mjs'

export function transferDeckkit(query, input, assets) {
  const reference = queryDeckkit(query, input, assets)
  const id = query === 'overview-detail' ? 'editorial-photo' : 'clear-impact'
  const target = fitCapability(id, query, reference.source, assets)
  return { reference, target }
}
