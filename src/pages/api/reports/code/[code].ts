import type { APIRoute } from 'astro'

import { prisma } from '@/db'
import { badRequest, isSafeCode, jsonResponse } from '@/lib/helper/guard'

export const GET: APIRoute = async ({ params }) => {
  try {
    const code = `${params.code ?? ''}`.trim().toLowerCase()
    if (!isSafeCode(code)) return badRequest('Invalid report code')

    const allReports = await prisma.report.findMany({
      where: { show: true },
      orderBy: { number: 'desc' },
      select: {
        id: true,
        title: true,
        name: true,
        number: true,
        createdAt: true,
      },
    })

    const matching = allReports
      .filter((r) => r.name.toLowerCase() === code)
      .map((r) => ({
        id: r.id,
        title: r.title,
        name: r.name,
        number: r.number,
        createdAt: r.createdAt,
      }))

    if (matching.length === 0) return jsonResponse([])

    const covers = await prisma.reportItem.findMany({
      where: { reportId: { in: matching.map((m) => m.id) } },
      orderBy: { order: 'asc' },
      select: { reportId: true, fileName: true },
    })

    const coverByReport = new Map<number, string>()
    for (const item of covers) {
      if (!coverByReport.has(item.reportId)) coverByReport.set(item.reportId, item.fileName)
    }

    const reports = matching
      .filter((m) => coverByReport.has(m.id))
      .map((m) => ({ ...m, coverImg: coverByReport.get(m.id)! }))

    return jsonResponse(reports)
  } catch (error) {
    return jsonResponse({ error: `Something went wrong in api/reports/code route: ${error}` }, 500)
  }
}
