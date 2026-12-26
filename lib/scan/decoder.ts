/**
 * 2-ج (S2766): one reader for every camera screen. Chrome / Edge / Android read by the browser itself; an iPhone (Safari) and
 * Firefox have no BarcodeDetector, so the same picture is read by a small library, loaded only there. Browser only.
 */
export type FrameReader = (video: HTMLVideoElement) => Promise<string | null>
const NATIVE = ['qr_code', 'code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a']

interface Detector { detect(v: HTMLVideoElement): Promise<{ rawValue?: string }[]> }
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> }

async function nativeReader(): Promise<FrameReader | null> {
  const D = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector
  if (!D) return null
  try {
    const known = await D.getSupportedFormats?.()
    const formats = known ? NATIVE.filter((f) => known.includes(f)) : NATIVE.slice(0, 5)
    if (!formats.includes('qr_code')) return null
    const d = new D({ formats })
    return async (v) => (await d.detect(v))[0]?.rawValue?.trim() || null
  } catch { return null }
}

/** Reads grey pixels: kept apart so a test can hand it a drawn label. */
export async function pixelReader(): Promise<(grey: Uint8ClampedArray, w: number, h: number) => string | null> {
  const z = await import('@zxing/library')
  const reader = new z.MultiFormatReader()
  reader.setHints(new Map<number, unknown>([
    [z.DecodeHintType.POSSIBLE_FORMATS, [z.BarcodeFormat.QR_CODE, z.BarcodeFormat.CODE_128, z.BarcodeFormat.EAN_13, z.BarcodeFormat.EAN_8, z.BarcodeFormat.CODE_39, z.BarcodeFormat.UPC_A]],
    [z.DecodeHintType.TRY_HARDER, true],
  ]) as never)
  return (grey, w, h) => {
    try { return reader.decodeWithState(new z.BinaryBitmap(new z.HybridBinarizer(new z.RGBLuminanceSource(grey, w, h)))).getText().trim() || null }
    catch { return null /* nothing readable in this picture */ }
    finally { reader.reset() }
  }
}

async function libraryReader(): Promise<FrameReader> {
  const read = await pixelReader(), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })
  let last = 0
  return async (v) => {
    // about 6 pictures a second: quick to the hand, and the phone does not get hot
    if (!ctx || !v.videoWidth || Date.now() - last < 160) return null
    last = Date.now()
    const k = Math.min(1, 960 / v.videoWidth), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k)
    canvas.width = w; canvas.height = h
    ctx.drawImage(v, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data, grey = new Uint8ClampedArray(w * h)
    for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (px[j] * 306 + px[j + 1] * 601 + px[j + 2] * 117) >> 10
    return read(grey, w, h)
  }
}
export const cameraPossible = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
export async function frameReader(): Promise<FrameReader> { return (await nativeReader()) ?? libraryReader() }
