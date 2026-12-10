import { NextResponse } from "next/server";
import { supportPlaneAuthError } from "@/lib/support-plane-auth";
import { getUser, setPassword } from "@/lib/support-users";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const denied = supportPlaneAuthError(request);
  if (denied) return denied;

  const { id } = await ctx.params;
  if (!id?.trim()) {
    return NextResponse.json({ error: "Missing user id." }, { status: 400 });
  }

  try {
    const user = await getUser(id.trim());
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    return NextResponse.json({ user });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load user.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const denied = supportPlaneAuthError(request);
  if (denied) return denied;

  const { id } = await ctx.params;
  if (!id?.trim()) {
    return NextResponse.json({ error: "Missing user id." }, { status: 400 });
  }

  let body: { password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const password = body.password ?? "";
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }

  try {
    const user = await setPassword(id.trim(), password);
    console.info(
      JSON.stringify({
        event: "support_password_change",
        userId: user.id,
        email: user.email,
        at: new Date().toISOString(),
      })
    );
    return NextResponse.json({ user, ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not change password.";
    const status = /at least 8/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
