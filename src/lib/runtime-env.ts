import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// Astro and the Node adapter do not load .env files at runtime in production.
// Load the env file that the deployment mounts at /app/.env into process.env,
// so astro:env secrets and process.env reads work without a rebuild.
const envFile = process.env.ENV_FILE || resolve(process.cwd(), '.env')

if (existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile)
  } catch (error) {
    console.error(`[env] Failed to load ${envFile}`, error)
  }
}
