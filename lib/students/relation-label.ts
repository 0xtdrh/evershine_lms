/** How a guardian is related to the child, in the reader's language (saved as Father / Mother / Guardian / Other; anything typed by hand stays as it is). Pure. */
export const RELATIONS: [string, string, string][] = [['Father', 'Father', 'أب'], ['Mother', 'Mother', 'أم'], ['Guardian', 'Other guardian', 'ولي أمر تاني'], ['Other', 'Other', 'قريب']]

export function relationLabel(v: string | null | undefined, ar: boolean): string {
  const o = RELATIONS.find((r) => r[0].toLowerCase() === String(v ?? '').trim().toLowerCase())
  return o ? o[ar ? 2 : 1] : String(v ?? '')
}
