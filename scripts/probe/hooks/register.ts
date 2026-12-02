import type { Register } from 'claude-code'

import { createRecorder } from './recorder.mjs'

const KEY = 'probe'
const FLUSH_EVERY = 25

export const register: Register = on => {
  let recorder: ReturnType<typeof createRecorder> | undefined
  let unsaved = 0
  let isSaving = false

  // The size of one entry's record, so a hit that adds a shape, an id or a name is saved at once.
  const sizeOf = (entry: unknown) => JSON.stringify(entry ?? 0).length

  // The probe never changes what it hears: every hook below answers `next(e)`, and a failure while recording is dropped.
  // Every `$` call is spelled out in the hooks, as `claude plugin validate` reads them.
  on('*', async ($, e, next) => {
    const name = next.event

    // ui.render is heard by the hook below, with its component; the probe's own store calls are skipped.
    if (name !== 'ui.render' && !name.startsWith('store.')) {
      try {
        recorder ??= createRecorder(undefined, (await $.store.get(KEY)) as never)
        const before = sizeOf(recorder.toJSON().events[name])
        recorder.recordEvent(name, e)
        unsaved += 1
        const isNew = sizeOf(recorder.toJSON().events[name]) !== before

        if ((isNew || unsaved >= FLUSH_EVERY) && !isSaving) {
          isSaving = true
          unsaved = 0
          await $.store.set(KEY, recorder.toJSON()).finally(() => {
            isSaving = false
          })
        }
      } catch {
        // Recording must not change the session; a full store loses this write only.
      }
    }

    return next(e)
  })

  // Every plugin's and the engine's drawings, not only this plugin's own.
  on('ui.render', { plugin: '*' }, async ($, e, next) => {
    try {
      recorder ??= createRecorder(undefined, (await $.store.get(KEY)) as never)
      const before = sizeOf(recorder.toJSON().renders[e.component])
      recorder.recordRender(e.component, e.requestId, e.props, e.surface)
      unsaved += 1
      const isNew = sizeOf(recorder.toJSON().renders[e.component]) !== before

      if ((isNew || unsaved >= FLUSH_EVERY) && !isSaving) {
        isSaving = true
        unsaved = 0
        await $.store.set(KEY, recorder.toJSON()).finally(() => {
          isSaving = false
        })
      }
    } catch {
      // Recording must not change the session.
    }

    return next(e)
  })
}
