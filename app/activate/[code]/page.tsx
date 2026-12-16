import { ActivateForm } from '@/components/class-lists/ActivateForm'

/** Schools pack B piece 2: the link / QR on the paper the school gave opens this with the code filled in. */
export default async function ActivateCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <ActivateForm code={decodeURIComponent(code)} />
}
