import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { chromium, expect } from '@playwright/test'
import { fixture } from './fixture.js'

test('register through the opt-in production UI using a disposable mailbox', async (t) => {
  const site = express()
  const server = createServer(site)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const { email, app, db, code, close } = await fixture(origin)
  t.after(close)
  site.use(express.static('../../dist'))
  site.use(app)
  const browser = await chromium.launch({ channel: process.env.CI ? 'chromium' : 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.goto(origin)
  await page.getByTitle('Create account').click()
  await page.getByLabel('Email address').fill(email)
  await page.getByText('Send code', { exact: true }).click()
  await page.getByLabel('Verification code').waitFor()
  await page.getByLabel('Verification code').fill(code())
  await page.getByLabel('Display name').fill('CodyArc QA')
  await page.getByLabel('Password', { exact: true }).fill('my test password for a local example')
  await page.getByText('Verify and create account', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Account created' })).toBeVisible()
  assert.equal((await db.user.findUniqueOrThrow({ where: { email } })).displayName, 'CodyArc QA')
  assert.equal((await page.context().cookies()).length, 0)
  await page.getByText('Continue locally').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.getByTitle('Sign in', { exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'CodyArc account' })
  await panel.getByLabel('Email address').fill(email)
  await panel.getByLabel('Password').fill('my test password for a local example')
  await panel.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(panel).toContainText(email)
  await page.reload()
  await page.getByTitle('Account', { exact: true }).click()
  await panel.getByText('Sign out everywhere').click()
  await expect(page.getByTitle('Sign in', { exact: true })).toBeVisible()
})
