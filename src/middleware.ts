import '@/lib/runtime-env'

import { defineMiddleware, sequence } from 'astro:middleware'

import { auth } from '@/lib/auth'
import { $activePage, setActivePage } from '@/stores/routes'

const pageMiddleware = defineMiddleware((context, next) => {
  setActivePage(context.url.pathname)
  // Read the value directly; subscribing here leaked one listener (and the
  // request context it closes over) per request.
  context.locals.page = $activePage.get()
  return next()
})

const authMiddleware = defineMiddleware(async (context, next) => {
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
