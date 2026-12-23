// The builder draws each Code and Markdown node as its source text and returns it as a leaf, with a holder that the
// app's own lazy component fills with the formatted content. That component needs the app's React providers, which
// this page does not have, so a leaf whose holder is still empty was not drawn.

/** Every node of one type in a tree. */
function nodesIn(node, type) {
  if (!node || typeof node !== 'object') return []
  return [...(node.type === type ? [node] : []), ...(Array.isArray(node.children) ? node.children.flatMap((n) => nodesIn(n, type)) : [])]
}
export const clientsIn = (tree) => nodesIn(tree, 'Client'), svgsIn = (tree) => nodesIn(tree, 'Svg')

/** The diagnostic for the Client modules of a drawing, or null without one: Desktop runs them in a runner of its own. */
export function undrawnClients(clients) {
  if (!clients.length) return null
  const missed = clients.map((n) => ({ key: n.props?.key ?? null, module: n.props?.module ?? null }))
  return {
    code: 'CLIENT_NOT_DRAWN',
    severity: 'warn',
    message: `Not drawn: ${missed.map((m) => `Client(${m.key ?? '?'})${m.module ? ` from ${m.module}` : ''}`).join(', ')}. Desktop runs a Client module in a runner of its own, which the preview does not start, so its place in the PNG is empty; look at it in the app`,
    clients: missed,
  }
}

/** The diagnostic for the leaves nothing drew, or null when each holder has content. */
export function undrawnLeaves(leaves) {
  const missed = leaves.filter((l) => !l.holder?.childNodes.length).map((l) => ({ type: l.node.type, key: l.node.props?.key ?? null }))
  if (!missed.length) return null
  return {
    code: 'LEAF_NOT_DRAWN',
    severity: 'warn',
    message: `Not drawn: ${missed.map((l) => (l.key ? `${l.type}(${l.key})` : l.type)).join(', ')}. The PNG shows the source text, not what Desktop draws; its size moves the region, the crop and what follows it, and no check judges it; this preview cannot supply the app's providers for it, so check it in the app`,
    leaves: missed,
  }
}

/** The diagnostics for the pictures that Desktop or the browser refuses, one for each reason: `missed` has { type, alt, why }. */
export function undrawnPictures(missed) {
  return [...new Set(missed.map((m) => m.why))].map((why) => {
    const pictures = missed.filter((m) => m.why === why).map(({ type, alt }) => ({ type, alt }))
    return { code: 'PICTURE_NOT_DRAWN', severity: 'error', message: `Not drawn: ${pictures.map(({ type, alt }) => (alt ? `${type} "${alt.slice(0, 40)}"` : `${type} without alt`)).join(', ')}. Only the alt text is in its place, in Desktop too. ${why}`, pictures }
  })
}

/**
 * Whether a node paints by its own props, as Desktop 18.19841's `Qs` (chunk c2719cf1b): a Box with a string fill or a
 * non-empty border style, a Text with a string fill or inverse, or another node whose `style` keeps something once
 * Desktop's sanitizer `Zs` has cut it to 4,000 characters, blanked its comments and refused it for any of its patterns.
 */
export function styleInk(node) {
  const p = node.props ?? {}
  if (node.type === 'Box') return typeof p.backgroundColor === 'string' || (typeof p.borderStyle === 'string' && p.borderStyle !== '')
  if (node.type === 'Text') return typeof p.backgroundColor === 'string' || p.inverse === true
  if (typeof p.style !== 'string') return false
  const refused = new RegExp(['\\\\', '<', 'url\\s*\\(', 'image-set\\s*\\(', 'image\\s*\\(', 'src\\s*\\(', 'element\\s*\\(', 'expression\\s*\\(', '-moz-binding', 'behavior\\s*:', '@(?!(?:-webkit-)?(?:keyframes|media|supports|layer|container)\\b)', '--engine-blur-off'].join('|'), 'i')
  const cut = p.style.slice(0, 4000), bare = cut.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
  return !refused.test(cut) && !refused.test(bare) && bare.trim() !== ''
}
