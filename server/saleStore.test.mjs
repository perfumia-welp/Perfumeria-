/*
 * The browser's copy of the highest discount (src/services/saleHighlight.ts).
 * Run with `npm run test:server`.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { createSaleStore } from "../src/services/saleHighlight.ts"

const answer = (body, ok = true) => async () => ({ ok, json: async () => body })
const READY = { status: "ready", percentage: 35 }

test("starts pending, then holds the server's figure", async () => {
  const store = createSaleStore({ fetch: answer(READY) })
  assert.deepEqual(store.get(), { status: "pending" })
  let changes = 0
  store.subscribe(() => changes++)
  await store.load()
  assert.deepEqual(store.get(), READY)
  assert.equal(changes, 1)
})

test("starts from the figure the page arrived with, and keeps it if the request fails", async () => {
  const store = createSaleStore({ initial: () => READY, fetch: async () => { throw new Error("offline") } })
  assert.deepEqual(store.get(), READY)
  await store.load()
  assert.deepEqual(store.get(), READY)
})

test("shows no figure when the request fails or the answer is not a real percentage", async () => {
  for (const fetch of [
    async () => { throw new Error("offline") },
    answer(READY, false),
    answer("<!doctype html>"),
    answer({ status: "ready", percentage: 0 }),
    answer({ status: "ready", percentage: 100 }),
    answer({ status: "ready", percentage: "35" }),
    answer({ status: "ready", percentage: 12.5 }),
    answer({ status: "ready" }),
  ]) {
    const store = createSaleStore({ fetch })
    await store.load()
    assert.deepEqual(store.get(), { status: "unknown" })
  }
})

test("asks once, and again only after a minute", async () => {
  let clock = 0
  let requests = 0
  const store = createSaleStore({ now: () => clock, fetch: async (...args) => (requests++, answer(READY)(...args)) })
  await Promise.all([store.load(), store.load(), store.load()])
  assert.equal(requests, 1)
  clock += 30_000
  await store.load()
  assert.equal(requests, 1)
  clock += 31_000
  await store.load()
  assert.equal(requests, 2)
})
