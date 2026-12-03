/**
 * Owner 4/12: the old template «Admissions» page (Pakistani classes, an entrance test…) is gone — anyone who opens /admissions
 * goes to TechNova's registration (/register). The online application form /admissions/apply stays as it is.
 */
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default function AdmissionsPage() {
  redirect('/register')
}
