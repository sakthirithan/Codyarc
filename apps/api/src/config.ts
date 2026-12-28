import { z } from 'zod'
const port = z.coerce.number().int().min(1).max(65535)
const config = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    WEB_ORIGIN: z.url().refine((s) => {
      const url = new URL(s)
      return ['http:', 'https:'].includes(url.protocol) && url.origin === s
    }),
    API_PORT: port.default(4100),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    SMTP_HOST: z.string().trim().min(1),
    SMTP_PORT: port,
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    EMAIL_FROM: z.email(),
  })
  .refine((v) => Boolean(v.SMTP_USER) === Boolean(v.SMTP_PASSWORD))
export type Config = z.infer<typeof config>
export function parseConfig(env: NodeJS.ProcessEnv) {
  const parsed = config.safeParse(env)
  if (!parsed.success) throw Error('Invalid API configuration. See .env.example.')
  const c = parsed.data
  if (
    c.NODE_ENV !== 'production' &&
    (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.WEB_ORIGIN).hostname) ||
      !['localhost', '127.0.0.1', '::1'].includes(c.SMTP_HOST))
  )
    throw Error('Development and test require local SMTP and web origins.')
  if (c.NODE_ENV === 'production') {
    const uri = new URL(c.DATABASE_URL)
    if (
      !c.WEB_ORIGIN.startsWith('https://') ||
      !c.SMTP_USER ||
      !uri.password ||
      uri.password === 'CHANGE_ME' ||
      uri.search !== '?sslmode=verify-full'
    )
      throw Error(
        'Production requires HTTPS, authenticated SMTP and a verified PostgreSQL TLS connection.',
      )
  }
  return c
}
