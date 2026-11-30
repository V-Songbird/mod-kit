// The builder draws each Code and Markdown node as its source text and returns it as a leaf, with a holder that the
// app's own lazy component fills with the formatted content. That component needs the app's React providers, which
// this page does not have, so a leaf whose holder is still empty was not drawn.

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
