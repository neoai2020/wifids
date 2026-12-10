import { NextResponse } from "next/server";
import { supportPlaneAuthError } from "@/lib/support-plane-auth";
import { listUsers, searchUsers } from "@/lib/support-users";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = supportPlaneAuthError(request);
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const page = Number(params.get("page") ?? "1");
  const perPage = Number(params.get("perPage") ?? "100");

  try {
    if (q) {
      const users = await searchUsers(q, Math.min(500, Math.max(perPage || 100, 100)));
      return NextResponse.json({
        users,
        page: 1,
        perPage: users.length,
        hasMore: false,
        query: q,
      });
    }

    const result = await listUsers(page, perPage);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load users.";
    const status = /SUPPORT_PLANE_SECRET|SUPABASE_SERVICE_ROLE_KEY|NEXT_PUBLIC_SUPABASE_URL/i.test(
      message
    )
      ? 503
      : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
