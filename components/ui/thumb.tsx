/* eslint-disable @next/next/no-img-element */
/**
 * S333: a picture that downloads only the size it is shown at (lib/ui/image-size.ts), lazily, without blocking the
 * screen. `size` = the shown width in CSS pixels.
 */
import type { ImgHTMLAttributes } from 'react'
import { shrinkImage } from '@/lib/ui/image-size'

export function Thumb({ src, size, alt = '', ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string | null | undefined; size: number }) {
  return <img src={shrinkImage(src, size)} alt={alt} loading="lazy" decoding="async" {...rest} />
}
