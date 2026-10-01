import type { APIRoute } from 'astro'

import { prisma } from '@/db'

export const GET: APIRoute = async ({ request, url }) => {
  try {
    const { searchParams } = url
    const take = Math.min(Math.max(Number(searchParams.get('take')) || 5, 1), 50)
    const skip = Math.max(Number(searchParams.get('skip')) || 0, 0)

    const reportNames = await prisma.report.groupBy({
      by: ['name'],
      skip: skip,
      take: take,
      _max: {
        number: true,
      },
      _count: {
        _all: true,
      },
      orderBy: {
        _max: {
          createdAt: 'desc',
        },
      },
    })

    const reports = (
      await Promise.all(
        reportNames.map(async (r) => {
          const report = await prisma.report.findFirst({
            where: {
              name: r.name,
              number: r._max.number ?? undefined,
              show: true,
            },
            select: {
              id: true,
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
                take: 1,
              },
            },
          })

          if (!report?.files?.[0]) return null

          return {
            id: report.id,
            title: report.title,
            name: report.name,
            number: report.number,
            coverImg: report.files[0].fileName,
            reportCount: r._count._all,
          }
        }),
      )
    ).filter((r) => r !== null)

    return new Response(JSON.stringify(reports), {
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
