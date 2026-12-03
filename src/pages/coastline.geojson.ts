import { open } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import type { APIRoute } from 'astro'

const filename = 'coastline.geojson.gz'
// The standalone adapter places endpoint chunks in server/chunks and assets in client.
const assetPath = import.meta.env.DEV
  ? resolve('public', filename)
  : resolve(dirname(fileURLToPath(import.meta.url)), '../../client', filename)

export const GET: APIRoute = async ({ request }) => {
  const accepted = new Map<string, boolean>()
  for (const token of (request.headers.get('accept-encoding') ?? '').split(',')) {
    const [coding, weight] = token.toLowerCase().trim().split(';')
    accepted.set(coding.trim(), weight === undefined || Number(weight.split('=')[1]) > 0)
  }
  const gzip = accepted.get('gzip') ?? accepted.get('*') ?? false
  const asset = await open(assetPath)
  const stream = Readable.toWeb(asset.createReadStream()) as ReadableStream<Uint8Array<ArrayBuffer>>
  const headers = new Headers({
    'Content-Type': 'application/geo+json',
    'Cache-Control': 'public, max-age=86400',
    Vary: 'Accept-Encoding',
  })
  if (gzip) {
    headers.set('Content-Encoding', 'gzip')
    return new Response(stream, { headers })
  }
  return new Response(stream.pipeThrough(new DecompressionStream('gzip')), { headers })
}
