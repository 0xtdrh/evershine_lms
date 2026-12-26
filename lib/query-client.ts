import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { notify } from './notify'
import { L } from './i18n/client'
import { hasUnsavedTyping } from './ui/typed-guard'

export const queryClient: QueryClient = new QueryClient({
  // Final test 14/12: 18 screens stayed empty (or «loading») when the server failed. One message for the whole screen, with a
  // button that loads again. Only a server fault with nothing on the screen yet: refusals (4xx) belong to the screen itself, and
  // a stopped database (503) has its own bar.
  queryCache: new QueryCache({
    onError: (e, q) => {
      const status = (e as { status?: number }).status ?? 0
      if (status < 500 || status === 503 || q.state.data !== undefined || q.meta?.quiet) return
      notify.error(L('Some of this page did not load', 'جزء من الصفحة ماحمّلش'), {
        id: 'load-failed', description: e.message, duration: 30_000, // the screen under it looks empty: time to read it and press
        action: { label: L('Try again', 'جرّب تاني'), onClick: () => { void queryClient.refetchQueries({ type: 'active', predicate: (x) => x.state.status === 'error' }) } },
      })
    },
  }),
  // Final test 14/12: 17 buttons (delete a question, cancel a period, stop a share…) said nothing when the server refused. A save
  // without its own onError now shows the reason; work that runs by itself says so with meta: { quiet: true }.
  mutationCache: new MutationCache({
    onError: (e, _v, _c, m) => { if (!m.options.onError && !m.meta?.quiet) notify.error(e.message) },
  }),
  defaultOptions: {
    // S2657 (25/12): the default stops a save while the phone is offline: the button turned for ever, and when the internet came
    // back the save was sent by itself with what was on the screen THEN (attendance of group A pressed, group B recorded).
    // «always» = it runs now or fails now, and nothing goes out later by itself. The quiz and the homework wait on purpose (own setting).
    mutations: { networkMode: 'always' },
    queries: {
      staleTime: 60 * 1000,
      // Q06 / S900 (owner 15/12): back to this tab → lists load again (another tab may have changed them), but NEVER while
      // something typed here is not saved (an open form keeps what the person wrote). Same data = same object, so screens
      // that fill a form from the data are not touched unless the data really changed.
      refetchOnWindowFocus: () => !hasUnsavedTyping(),
      refetchOnReconnect: () => !hasUnsavedTyping(), // S2657: the same when the internet comes back (the last words typed were wiped)
      retry: 1,
    },
  },
})

export default queryClient
