import { NextResponse } from "next/server";
import { getConfig, setConfig, getAllConfig } from "@/lib/db";
import { isAdministrator } from "@/lib/dp-identity";

/**
 * The keys an author may read and write here: how the app looks. Every other key (the rented GPU's state with its
 * model key, the agents' settings) is the administrators', as the AI is (middleware.ts).
 */
const AUTHOR_KEYS = new Set(["theme.color", "theme.mode"]);

const refused = () =>
  NextResponse.json({ success: false, error: "This setting is for administrators (ADMIN)." }, { status: 403 });

/**
 * GET /api/config
 * Get all config values or a specific one via ?key=xxx (an author: only the keys above)
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const key = searchParams.get("key");

    if (key) {
      if (!AUTHOR_KEYS.has(key) && !(await isAdministrator(request))) return refused();
      // An unset key is a normal "no value yet" state, not an error. Return 200
      // with a null value so callers fall back to their default without a
      // spurious 404 in the browser console. (getConfig returns null if unset.)
      const value = getConfig(key);
      return NextResponse.json({ success: true, config: { key, value } });
    }

    // Return all config (an author: only the keys above)
    const all = getAllConfig();
    const config = (await isAdministrator(request)) ? all : all.filter((c) => AUTHOR_KEYS.has(c.key));
    return NextResponse.json({ success: true, config });
  } catch (error) {
    console.error("Error getting config:", error);
    return NextResponse.json(
      { success: false, error: "Failed to get config" },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/config
 * Set a config value (an author: only the keys above)
 * Body: { key: string, value: string, description?: string }
 */
export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { key, value, description } = body;

    if (!key || value === undefined) {
      return NextResponse.json(
        { success: false, error: "Missing required fields: key and value" },
        { status: 400 }
      );
    }

    if (!AUTHOR_KEYS.has(key) && !(await isAdministrator(request))) return refused();

    setConfig(key, value, description);
    return NextResponse.json({ success: true, key, value });
  } catch (error) {
    console.error("Error setting config:", error);
    return NextResponse.json(
      { success: false, error: "Failed to set config" },
      { status: 500 }
    );
  }
}
