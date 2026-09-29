import { isSafeCode, isSafeNumber, isWithinDir } from '@/lib/helper/guard'

describe('isSafeCode', () => {
  test.each(['wp012021', 'drought202304', 'test00', 'eswm012021', 'a1-b_c'])('accepts %s', (value) => {
    expect(isSafeCode(value)).toBe(true)
  })

  test.each(['', '../etc', 'a/b', 'WP', 'a'.repeat(33), 'a b', 'a\\b', '.hidden'])('rejects %s', (value) => {
    expect(isSafeCode(value)).toBe(false)
  })
})

describe('isSafeNumber', () => {
  test.each(['1', '001', '009', '1234'])('accepts %s', (value) => {
    expect(isSafeNumber(value)).toBe(true)
  })

  test.each(['', '12345', '1..', '../', '1/2', '-1', '1e3'])('rejects %s', (value) => {
    expect(isSafeNumber(value)).toBe(false)
  })
})

describe('isWithinDir', () => {
  test('allows paths inside the base directory', () => {
    expect(isWithinDir('/srv/resources/reports', '/srv/resources/reports')).toBe(true)
    expect(isWithinDir('/srv/resources/reports', '/srv/resources/reports/wp01/001/img')).toBe(true)
    expect(isWithinDir('/srv/resources/reports', '/srv/resources/reports/a/../b')).toBe(true)
  })

  test('rejects paths outside the base directory', () => {
    expect(isWithinDir('/srv/resources/reports', '/srv/resources/reportsevil')).toBe(false)
    expect(isWithinDir('/srv/resources/reports', '/srv/resources/reports/../../etc/passwd')).toBe(false)
    expect(isWithinDir('/srv/resources/reports', '/etc/passwd')).toBe(false)
  })
})
