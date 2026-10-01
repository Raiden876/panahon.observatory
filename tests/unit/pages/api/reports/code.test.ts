import { GET } from '@/pages/api/reports/code/[code]'

import { prisma } from '@/db'

vi.mock('@/db', () => ({
  prisma: {
    report: { findMany: vi.fn() },
    reportItem: { findMany: vi.fn() },
  },
}))

const mReport = vi.mocked(prisma.report.findMany)
const mItem = vi.mocked(prisma.reportItem.findMany)

const call = (code: string) => GET({ params: { code } } as unknown as Parameters<typeof GET>[0])
const body = async (res: Response) => JSON.parse(await res.text())

beforeEach(() => {
  mReport.mockReset()
  mItem.mockReset()
})

test('returns all reports for a code, newest first', async () => {
  mReport.mockResolvedValue([
    { id: 3, title: 'MAN-YI 003', name: 'wp252024', number: 3, createdAt: new Date('2024-11-17') },
    { id: 1, title: 'MAN-YI 001', name: 'wp252024', number: 1, createdAt: new Date('2024-11-15') },
  ] as never)
  mItem.mockResolvedValue([
    { reportId: 3, fileName: 'wp252024/003/img/000.png' },
    { reportId: 3, fileName: 'wp252024/003/img/001.png' },
    { reportId: 1, fileName: 'wp252024/001/img/000.png' },
  ] as never)

  const res = await call('wp252024')
  expect(res.status).toBe(200)
  const reports = await body(res)
  expect(reports.map((i: { number: number }) => i.number)).toEqual([3, 1])
  expect(reports[0].coverImg).toBe('wp252024/003/img/000.png')
})

test('matches case-insensitively', async () => {
  mReport.mockResolvedValue([
    { id: 1, title: 'x', name: 'WP252024', number: 1, createdAt: new Date() },
  ] as never)
  mItem.mockResolvedValue([{ reportId: 1, fileName: 'wp252024/001/img/000.png' }] as never)

  const res = await call('wp252024')
  expect(res.status).toBe(200)
  expect(await body(res)).toHaveLength(1)
})

test('rejects an unsafe code', async () => {
  const res = await call('../etc')
  expect(res.status).toBe(400)
  expect(mReport).not.toHaveBeenCalled()
})

test('returns an empty list when nothing matches', async () => {
  mReport.mockResolvedValue([] as never)
  const res = await call('wp252024')
  expect(res.status).toBe(200)
  expect(await body(res)).toEqual([])
  expect(mItem).not.toHaveBeenCalled()
})
