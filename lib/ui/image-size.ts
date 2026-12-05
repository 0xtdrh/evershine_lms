/**
 * Batch 4 (S333, speed, owner 5/12): pictures shrink automatically. A public Cloudinary picture is asked for at the
 * size it is shown (×2 for sharp screens), in the best format the browser takes (f_auto: AVIF/WebP) and an automatic
 * quality — a 3 MB phone photo shown as a 40 px circle becomes a few KB.
 * Left as they are: data: URLs, our own files, signed links (`/s--…--/`: changing them breaks the signature),
 * private (`authenticated`) files and links that already carry a size.
 */
const UPLOAD = '/image/upload/'

export function shrinkImage(src: string | null | undefined, width: number): string {
  if (!src) return ''
  if (!/^https:\/\/res\.cloudinary\.com\//.test(src)) return src
  const i = src.indexOf(UPLOAD)
  if (i < 0 || src.includes('/s--')) return src
  const rest = src.slice(i + UPLOAD.length)
  // the first part after /upload/ is already a transformation (w_…, c_…, f_…, q_…) → keep the link
  if (/^([a-z]{1,2}_[^/]+,?)+\//.test(rest)) return src
  const w = Math.min(2000, Math.max(16, Math.round(width * 2)))
  return `${src.slice(0, i + UPLOAD.length)}f_auto,q_auto,c_limit,w_${w}/${rest}`
}
