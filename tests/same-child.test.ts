import { describe, expect, it } from 'vitest'
import { sameChild } from '@/lib/accounts/same-child'
import { joinNames } from '@/lib/notifications/events'

const fam = [{ firstName: 'أحمد', dob: '2015-03-02' }, { firstName: 'Jana', dob: '2017-01-01' }]
describe('S1391 the same child in one family', () => {
  it('same name and date = him, no question', () => expect(sameChild(fam, { firstName: 'jana ', dob: '2017-01-01' })).toEqual({ person: fam[1], doubt: false }))
  it('same name written another way, another date = him, the office checks', () => expect(sameChild(fam, { firstName: 'احمد', dob: '2016-03-02' })).toEqual({ person: fam[0], doubt: true }))
  it('another name = a new child', () => expect(sameChild(fam, { firstName: 'Omar', dob: '2015-03-02' })).toBeNull())
  it('a date missing in the file is a question too', () => expect(sameChild([{ firstName: 'Ali', dob: null }], { firstName: 'Ali', dob: '2016-01-01' })?.doubt).toBe(true))
  it('the parent himself is not his child of the same name', () => expect(sameChild([{ firstName: 'Ali', dob: '1985-01-01', isSelf: true }], { firstName: 'Ali', dob: '2016-01-01' })).toBeNull())
  it('two children with one name: only the date tells them apart', () => {
    const two = [{ firstName: 'Ali', dob: '2014-01-01' }, { firstName: 'Ali', dob: '2016-01-01' }]
    expect(sameChild(two, { firstName: 'Ali', dob: '2016-01-01' })?.person).toBe(two[1])
    expect(sameChild(two, { firstName: 'Ali', dob: '2018-01-01' })).toBeNull()
  })
})
describe('S1388 the names of one family', () => {
  it('joins one, two and three names once each', () => {
    expect(joinNames(['جنى'])).toEqual({ en: 'جنى', ar: 'جنى' })
    expect(joinNames(['Youssef', 'Jana', 'Jana', 'Adam'])).toEqual({ en: 'Youssef, Jana and Adam', ar: 'Youssef وJana وAdam' })
  })
})
