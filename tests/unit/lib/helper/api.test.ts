import { getLatestDate } from '@/lib/helper/api'

import { parse } from 'date-fns'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const state = vi.hoisted(() => ({ resourceDir: '' }))

vi.mock('@/lib/helper/pages', () => ({
  get resourceDir() {
    return state.resourceDir
  },
  resourcePath: '/resources',
}))

let workDir: string

beforeAll(async () => {
  workDir = await mkdtemp(path.join(tmpdir(), 'panahon-api-'))
  state.resourceDir = workDir
  await mkdir(path.join(workDir, 'model'), { recursive: true })
})

afterAll(async () => {
  await rm(workDir, { recursive: true, force: true })
})

test('success', async () => {
  const dtJSON = {
    year: '2024',
    month: '04',
    day: '30',
    hour: '02',
  }
  const dtStr = `${dtJSON.year}-${dtJSON.month}-${dtJSON.day}_${dtJSON.hour} +08`
  const dt = parse(dtStr, 'yyyy-MM-dd_HH X', new Date())

  await writeFile(path.join(workDir, 'model/info.json'), JSON.stringify(dtJSON))
  await writeFile(path.join(workDir, 'model/info_ewb.json'), JSON.stringify(dtJSON))

  await expect(getLatestDate()).resolves.toEqual(dt)
  await expect(getLatestDate('forecast')).resolves.toEqual(dt)
  await expect(getLatestDate('ewb')).resolves.toEqual(dt)
})

describe('error', () => {
  test('json file not found', async () => {
    await rm(path.join(workDir, 'model/info.json'), { force: true })
    await expect(getLatestDate('forecast')).resolves.toBeUndefined()
  })

  test('invalid json string', async () => {
    await writeFile(path.join(workDir, 'model/info.json'), '{"name": "John", "age": 30')
    await expect(getLatestDate('forecast')).resolves.toBeUndefined()
  })
})
