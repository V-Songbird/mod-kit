import type { Register } from 'claude-code'

import { createProbe } from './recorder.mjs'

const KEY = 'probe'

export const register: Register = on => {
  const probe = createProbe()

  // The probe never changes what it hears and never waits on its record or save: every hook below starts them
  // beside the dispatch and answers `next(e)` at once. It hears every plugin's events, store events included, and
  // skips only the dispatches its own hooks caused (`next.origin`), so its own saves are not recorded.
  // Every `$` call is spelled out in the hooks, as `claude plugin validate` reads them.
  on('*', ($, e, next) => {
    void probe.hear(next.event, e, next.origin.plugin, { get: () => $.store.get(KEY), set: value => $.store.set(KEY, value) })
    return next(e)
  })

  // Every plugin's and the engine's drawings, not only this plugin's own.
  on('ui.render', { plugin: '*' }, ($, e, next) => {
    void probe.draw(e, { get: () => $.store.get(KEY), set: value => $.store.set(KEY, value) })
    return next(e)
  })
}
