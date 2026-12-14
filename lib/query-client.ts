import { MutationCache, QueryClient } from '@tanstack/react-query'
import { notify } from './notify'

export const queryClient = new QueryClient({
  // Final test 14/12: 17 buttons (delete a question, cancel a period, stop a share…) said nothing when the server refused. A save
  // without its own onError now shows the reason; work that runs by itself says so with meta: { quiet: true }.
  mutationCache: new MutationCache({
    onError: (e, _v, _c, m) => { if (!m.options.onError && !m.meta?.quiet) notify.error(e.message) },
  }),
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

export default queryClient
