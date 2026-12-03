import '@/lib/runtime-env'

import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const configuredAuthUrl = process.env.BETTER_AUTH_URL
const baseURL = configuredAuthUrl === '${APP_SITE}' ? (process.env.APP_SITE || import.meta.env.SITE) : configuredAuthUrl
export const auth = betterAuth({
  baseURL,
  database: prismaAdapter(prisma, {
    provider: 'sqlite',
  }),
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ['x-forwarded-for', 'x-real-ip'],
    },
  },
  trustedOrigins: [import.meta.env.SITE],
})
