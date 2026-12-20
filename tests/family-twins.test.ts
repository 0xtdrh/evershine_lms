import { describe, expect, it } from 'vitest'
import { sameNameAndBirth, twinLevel } from '@/lib/family/twin-rules'
import { arCount, arNounFor, AR_NOUN } from '@/lib/i18n/plural'

const mum = { firstName: 'أحمد', lastName: 'سمير', dateOfBirth: '2016-05-04', phones: ['01011111111'] }
const dad = (x: object = {}) => ({ firstName: 'احمد', lastName: 'سمير علي', dateOfBirth: new Date('2016-05-04T00:00:00Z'), phones: ['01022222222'], ...x })
describe('X01 one child in two family accounts', () => {
  it('the same first name and birth date asks, also with another family name', () => expect(twinLevel(mum, dad())).toBe('LIKELY'))
  it('the whole name and the birth date is sure', () => expect(twinLevel(mum, dad({ lastName: 'سمير' }))).toBe('SURE'))
  it('the same mobile asks even when a date was typed wrong', () => expect(twinLevel(mum, dad({ dateOfBirth: '2016-04-05', phones: ['01011111111'] }))).toBe('LIKELY'))
  it('only the name is the same: two children', () => expect(twinLevel(mum, dad({ lastName: 'سمير', dateOfBirth: '2012-01-01' }))).toBeNull())
  it('a twin brother has another name: never him', () => expect(twinLevel(mum, dad({ firstName: 'محمد' }))).toBeNull())
  it('no birth date is never a match by date', () => expect(sameNameAndBirth({ firstName: 'Ali', dateOfBirth: null }, { firstName: 'Ali', dateOfBirth: null })).toBe(false))
})
describe('the word apart from its number', () => {
  it('follows the count', () => expect([1, 2, 5, 11].map((n) => arNounFor(n, AR_NOUN.stamp))).toEqual(['ختم', 'ختمين', 'أختام', 'ختم']))
  it('the two together read the same as before', () => expect(arCount(3, AR_NOUN.student)).toBe('3 طلاب'))
})
