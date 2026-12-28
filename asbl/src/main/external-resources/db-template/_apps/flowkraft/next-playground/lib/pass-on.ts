import type { NextRequest } from "next/server"

import { fetchFromDataPallas } from "@/lib/rb-config"

// DataPallas at this app's own address: the script of the web components (app/rb-webcomponents) and the reports they
// show (app/api/dp/reports).
//
// The browser asks this app, and this app asks DataPallas. So the pages work at whatever address this app is opened,
// http://localhost:8420 or https://portal.acme.com, with nothing to configure, and a visitor's browser never has to
// reach DataPallas.
//
// Of the visitor's request only these headers go along: the embed token decides what may be read, exactly as if the
// browser had asked DataPallas. This app's own token (DATAPALLAS_TOKEN) never does, and no cookie either.
const REQUEST_HEADERS = ["x-embed-token", "content-type", "accept", "if-none-match", "if-modified-since"]
const RESPONSE_HEADERS = ["content-type", "cache-control", "etag", "last-modified"]

/** Asks DataPallas what the browser asked this app: `path` under `folder`, with the same method, query and body. */
export async function passOn(request: NextRequest, folder: string, path: string[]): Promise<Response> {
  const target = `${folder}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`
  try {
    const answer = await fetchFromDataPallas(target, {
      method: request.method,
      headers: pick(request.headers, REQUEST_HEADERS),
      body: request.method === "POST" ? await request.arrayBuffer() : undefined,
      cache: "no-store",
    })
    return new Response(answer.body, { status: answer.status, headers: pick(answer.headers, RESPONSE_HEADERS) })
  } catch (error) {
    console.warn("[pass-on] DataPallas did not answer:", error)
    return new Response("DataPallas did not answer", { status: 502 })
  }
}

function pick(headers: Headers, names: string[]): Headers {
  const picked = new Headers()
  for (const name of names) {
    const value = headers.get(name)
    if (value) picked.set(name, value)
  }
  return picked
}
