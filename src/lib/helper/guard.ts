import type { APIContext } from 'astro'

import path from 'node:path'

const CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/
const NUMBER_PATTERN = /^\d{1,4}$/

export const isAuthenticated = (context: APIContext): boolean => Boolean(context.locals.user)

export const isSafeCode = (value: string): boolean => CODE_PATTERN.test(value)

export const isSafeNumber = (value: string): boolean => NUMBER_PATTERN.test(value)

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

export const unauthorized = () => jsonResponse({ error: 'Unauthorized' }, 401)

export const badRequest = (message: string) => jsonResponse({ error: message }, 400)

export const isWithinDir = (baseDir: string, targetPath: string): boolean => {
  const base = path.resolve(baseDir)
  const target = path.resolve(targetPath)
  return target === base || target.startsWith(base + path.sep)
}
