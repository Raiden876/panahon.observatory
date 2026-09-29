import type { APIRoute } from 'astro'

import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

import { prisma } from '@/db'
import { resourceDir } from '@/lib/helper/pages'
import { badRequest, isAuthenticated, isSafeCode, isSafeNumber, isWithinDir, unauthorized } from '@/lib/helper/guard'

export const POST: APIRoute = async (context) => {
  if (!isAuthenticated(context)) return unauthorized()

  const reportsDir = path.resolve(resourceDir, 'reports')
  const draftPath = path.resolve(reportsDir, 'draft.json')

  const reportConf = await readFile(draftPath)
    .then((d) => JSON.parse(d.toString()))
    .catch(() => null)

  if (!reportConf) return badRequest('No draft report to publish')

  const { title, code, num } = reportConf
  const repCode = `${code ?? ''}`.trim().toLowerCase()
  const repNum = `${num ?? ''}`.trim()

  if (!isSafeCode(repCode) || !isSafeNumber(repNum)) return badRequest('Invalid draft report data')

  const imgDir = path.resolve(reportsDir, repCode, repNum, 'img')
  if (!isWithinDir(reportsDir, imgDir)) return badRequest('Invalid report path')

  let imgs: string[]
  try {
    imgs = (await readdir(imgDir)).filter((f) => f.endsWith('.jpg') || f.endsWith('.png'))
  } catch {
    return badRequest('No images found for the draft report')
  }

  const imgSrc = `${repCode}/${repNum}/img`
  const repTitle = `${title ?? ''}`.trim().slice(0, 200)

  await prisma.report.create({
    data: {
      title: repTitle || repCode,
      name: repCode,
      number: Number(repNum),
      files: {
        create: imgs.map((img: string, idx) => {
          return {
            fileName: `${imgSrc}/${img}`,
            order: idx,
          }
        }),
      },
    },
  })

  return new Response(JSON.stringify('success'), {
    status: 200,
  })
}
