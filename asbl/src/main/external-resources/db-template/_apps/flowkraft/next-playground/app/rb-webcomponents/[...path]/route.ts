import type { NextRequest } from "next/server"

import { passOn } from "@/lib/pass-on"

type RouteContext = { params: Promise<{ path: string[] }> }

export async function GET(request: NextRequest, context: RouteContext) {
  return passOn(request, "/rb-webcomponents", (await context.params).path)
}
