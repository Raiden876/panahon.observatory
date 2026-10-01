import type { APIRoute } from 'astro'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { prisma } from '@/db'
import { resourceDir, resourcePath } from '@/lib/helper/pages'
import { badRequest, isAuthenticated, isSafeCode, isSafeNumber, isWithinDir, unauthorized } from '@/lib/helper/guard'

export const GET: APIRoute = async (context) => {
  try {
    const { id } = context.params
    let reportId = NaN

    if (id === 'latest') {
      const latestReport = await prisma.report.findMany({
        orderBy: {
          id: 'desc',
        },
        take: 1,
        select: {
          id: true,
        },
      })
      reportId = Number(latestReport[0]?.id ?? NaN)
    } else if (id && /^\d+$/.test(id)) {
      reportId = Number(id)
    }

    let files: string[] | undefined
    let staticFiles: string[] | undefined
    let code: string | undefined
    let number: number | undefined
    let reportCount: number | undefined

    if (id !== 'draft') {
      const res = await prisma.report.findUnique({
        where: {
          id: reportId,
        },
        select: {
          title: true,
          name: true,
          number: true,
          files: {
            select: {
              fileName: true,
            },
            orderBy: {
              order: 'asc',
            },
          },
          staticFiles: {
            select: {
              reportStaticItem: {
                select: {
                  fileName: true,
                },
              },
            },
          },
        },
      })

      files = res?.files?.map((f) => `${resourcePath}/reports/${f.fileName}`)
      staticFiles = res?.staticFiles?.map((f) => `${resourcePath}/reports/${f.reportStaticItem.fileName}`)

      if (res) {
        code = res.name
        number = res.number
        reportCount = await prisma.report.count({
          where: { name: res.name, show: true },
        })
      }
    } else {
      if (!isAuthenticated(context)) return unauthorized()

      const reportsBase = path.resolve(resourceDir, 'reports')
      const conf = await readFile(path.resolve(reportsBase, 'draft.json'), 'utf8').then((d) => JSON.parse(d))

      const repCode = `${conf?.code ?? ''}`.trim().toLowerCase()
      const repNum = `${conf?.num ?? ''}`.trim()

      if (!isSafeCode(repCode) || !isSafeNumber(repNum)) return badRequest('Invalid draft report data')

      const imgSrc = `reports/${repCode}/${repNum}/img`
      const sImgSrc = 'reports/img/draft'
      const imgDir = path.resolve(resourceDir, imgSrc)
      const sImgDir = path.resolve(resourceDir, sImgSrc)

      if (!isWithinDir(reportsBase, imgDir) || !isWithinDir(reportsBase, sImgDir)) {
        return badRequest('Invalid report path')
      }

      files = await readdir(imgDir).then((d) =>
        d.filter((f) => f.endsWith('.jpg') || f.endsWith('.png')).map((f) => `${resourcePath}/${imgSrc}/${f}`),
      )

      staticFiles = await readdir(sImgDir).then((d) =>
        d.filter((f) => f.endsWith('.jpg') || f.endsWith('.png')).map((f) => `${resourcePath}/${sImgSrc}/${f}`),
      )

      code = repCode
      number = Number(repNum)
    }

    const data = { files, staticFiles, code, number, reportCount }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  } catch (error) {
    return new Response(`Something went wrong in api/reports route!: ${error as string}`, {
      status: 501,
      statusText: 'Server error',
    })
  }
}
