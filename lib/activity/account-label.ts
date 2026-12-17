/** A family account = its mobile; a student account = its registration number (TN/YYYY/NNNN); else the e-mail. */
export function accountLabel(email: string): string {
  const phone = email.match(/^(?:guardian|parent|student)_(\d{8,15})@/)?.[1]
  if (phone) return phone
  const reg = email.match(/^tn(\d{4})(\d{4})@students\./i)
  return reg ? `TN/${reg[1]}/${reg[2]}` : email
}
