import '@/lib/runtime-env'

import { defineMiddleware, sequence } from 'astro:middleware'

import { auth } from '@/lib/auth'
import { pageForPath } from '@/stores/routes'

const pageMiddleware = defineMiddleware((context, next) => {
  context.locals.page = pageForPath(context.url.pathname)
  return next()
})

const authMiddleware = defineMiddleware(async (context, next) => {
  const path = context.url.pathname
  if (path === '/coastline.geojson' || path.startsWith('/api/ai-models/') || path.startsWith('/api/renewables/')) {
    context.locals.user = null
    context.locals.session = null
    return next()
  }
  const isAuthed = await auth.api.getSession({
    headers: context.request.headers,
  })

  if (isAuthed) {
    context.locals.user = isAuthed.user
    context.locals.session = isAuthed.session
  } else {
    context.locals.user = null
    context.locals.session = null
    if (context.locals.page?.auth) return context.redirect(`/login?ref=${context.locals.page.to}`)
  }

  return next()
})

export const onRequest = sequence(pageMiddleware, authMiddleware)
