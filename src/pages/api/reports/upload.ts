import type { APIRoute } from 'astro'

import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { pdf } from 'pdf-to-img'

import { getJob, createJob, removeJob } from '@/lib/job'
import { resourceDir } from '@/lib/helper/pages'
import { badRequest, isAuthenticated, isSafeCode, isSafeNumber, isWithinDir, unauthorized } from '@/lib/helper/guard'

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
const MAX_PAGES = 500

export const GET: APIRoute = async (context) => {
  if (!isAuthenticated(context)) return unauthorized()

  const { request, url } = context
  const jobId = url.searchParams.get('id') ?? ''

  const job = getJob(jobId)

  if (!job) return new Response('no such job', { status: 404 })

  let closed = false

  const stream = new ReadableStream({
    async start(controller) {
      const close = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }

      const send = (event: string, data: Object) => {
        if (closed) return
        controller.enqueue(`data: ${JSON.stringify({ event, ...data })}\n\n`)
      }
      const onProgress = (data: Object) => send('progress', data)
      const onDone = (data: Object) => {
        send('done', data)
        close()
      }
      const onError = (data: Object) => {
        send('error', data)
        close()
      }

      job.on('progress', onProgress)
      job.on('done', onDone)
      job.on('error', onError)

      // Clean up on disconnect
      request.signal.addEventListener('abort', () => {
        job.off('progress', onProgress)
        job.off('done', onDone)
        job.off('error', onError)
        close()
      })
    },
  })

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    },
  })
}

export const POST: APIRoute = async (context) => {
  if (!isAuthenticated(context)) return unauthorized()

  let data: FormData
  try {
    data = await context.request.formData()
  } catch {
    return badRequest('Invalid form data')
  }

  const repTitle = `${data.get('title') ?? ''}`.trim().slice(0, 200)
  const repCode = `${data.get('code') ?? ''}`.trim().toLowerCase()
  const repNumber = `${data.get('number') ?? ''}`.trim()

  if (!repTitle) return badRequest('Missing report title')
  if (!isSafeCode(repCode)) return badRequest('Invalid report code')
  if (!isSafeNumber(repNumber)) return badRequest('Invalid report number')

  const repFile = data.get('report')
  if (!(repFile instanceof File)) return badRequest('Missing report file')
  if (repFile.size === 0) return badRequest('Report file is empty')
  if (repFile.size > MAX_UPLOAD_BYTES) return badRequest('Report file is too large')

  const originalName = path.basename(repFile.name)
  if (!originalName.toLowerCase().endsWith('.pdf')) return badRequest('Only PDF files are allowed')

  const pdfBuffer = Buffer.from(await repFile.arrayBuffer())
  if (!/^\s*%PDF-/.test(pdfBuffer.subarray(0, 8).toString('latin1'))) {
    return badRequest('File is not a valid PDF')
  }

  const fileName = originalName.replace(/[^A-Za-z0-9._-]/g, '_')
  const repNum = repNumber.padStart(3, '0')
  const reportsDir = path.resolve(resourceDir, 'reports')
  const uploadDir = path.resolve(reportsDir, repCode, repNum)
  const pdfPath = path.resolve(uploadDir, fileName)

  if (!isWithinDir(reportsDir, uploadDir) || !isWithinDir(uploadDir, pdfPath)) {
    return badRequest('Invalid report path')
  }

  await mkdir(uploadDir, { recursive: true })

  const jobId = `${repCode}${repNum}`
  const job = createJob(jobId)

  ;(async function () {
    let pdfDoc: Awaited<ReturnType<typeof pdf>> | undefined
    try {
      await writeFile(pdfPath, pdfBuffer)
      job.emit('progress', { status: 'uploaded' })

      const reportConf = {
        title: repTitle,
        code: repCode,
        num: repNum,
      }
      await writeFile(path.resolve(reportsDir, 'draft.json'), JSON.stringify(reportConf))

      pdfDoc = await pdf(pdfPath, { scale: 2 })

      if (pdfDoc.length > MAX_PAGES) {
        throw new Error(`Report exceeds the ${MAX_PAGES} page limit`)
      }

      job.emit('progress', { total: pdfDoc.length, status: 'converting' })

      const imgDir = path.resolve(uploadDir, 'img')
      await rm(imgDir, { recursive: true, force: true })
      await mkdir(imgDir, { recursive: true })

      let i = 0
      for await (const img of pdfDoc) {
        const iStr = `${i}`.padStart(3, '0')
        const rdmStr = Math.random().toString(20).slice(2, 11)
        const imgName = `${iStr}-output-${rdmStr}.png`

        await writeFile(path.join(imgDir, imgName), img)
        job.emit('progress', { page: i + 1, total: pdfDoc.length, status: 'converted' })
        i++
      }
      job.emit('done', {})
    } catch (err) {
      console.error('Error processing report upload:', err)
      job.emit('error', { error: err instanceof Error ? err.message : String(err) })
    } finally {
      // Release the pdf.js document/worker; otherwise its memory lingers
      // until GC and repeated uploads can exhaust the heap.
      await pdfDoc?.destroy().catch(() => {})
      removeJob(jobId)
    }
  })()

  return new Response(JSON.stringify({ jobId }), {
    status: 200,
  })
}
