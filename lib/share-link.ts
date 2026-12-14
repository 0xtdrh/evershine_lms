/** Share a link: the phone's own share window, or WhatsApp where there is none. Closing the window does nothing. Browser only. */
export async function shareLink(text: string, url: string) {
  if (navigator.share) {
    try { await navigator.share({ title: 'TechNova', text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener')
}
