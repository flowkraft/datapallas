import type { NextRequest } from "next/server"

import { passOn } from "@/lib/pass-on"

// Of the DataPallas API only the reports: an embed token opens nothing else.

type RouteContext = { params: Promise<{ path: string[] }> }

export async function GET(request: NextRequest, context: RouteContext) {
  return passOn(request, "/api/reports", (await context.params).path)
}

export async function POST(request: NextRequest, context: RouteContext) {
  return passOn(request, "/api/reports", (await context.params).path)
}
