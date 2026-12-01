/** 6-1 forms: a copy of a form (forms:create). */
import { NextRequest } from 'next/server'
import { createdResponse } from '@/lib/api-response'
import { duplicateForm } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse(await duplicateForm(user!, (await params).id)) } catch (e) { return fail(e) }
}
