import { readPptxPackage } from '../pptx/pptx-package.mjs'

export function groupPlacement(source, slide, groupName, members) {
  if (!source) throw Error('Grouping existing members requires --source <pptx> for paint order')
  const pkg = readPptxPackage(source)
  const page = pkg.slides()[slide]
  if (!page) throw Error('Missing group source slide')
  const tree = pkg
    .partTree(page.part)
    .children.find((n) => n.local === 'cSld')
    ?.children.find((n) => n.local === 'spTree')
  if (!tree) throw Error('Missing shape tree')
  const names = tree.children
    .filter((n) => !['nvGrpSpPr', 'grpSpPr', 'extLst'].includes(n.local))
    .map(
      (n) =>
        n.children[0]?.children
          .find((p) => p.local === 'cNvPr')
          ?.attrs.find((a) => a.local === 'name')?.value,
    )
  const start = names.indexOf(members[0])
  const unique = (name) => name && names.indexOf(name) === names.lastIndexOf(name)
  if (
    start < 0 ||
    names.includes(groupName) ||
    members.some((name, i) => names[start + i] !== name || !unique(name))
  )
    throw Error(
      'Expected unique adjacent top-level members in paint order and an unused group name',
    )
  if (start + members.length === names.length) return []
  const anchor = names[start + members.length]
  if (!unique(anchor)) throw Error('Cannot establish a unique foreground anchor')
  return [
    {
      op: 'reorder-shape',
      slide,
      shape: { name: groupName },
      anchor: { name: anchor },
      placement: 'before',
    },
  ]
}
