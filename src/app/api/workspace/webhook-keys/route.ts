import { NextResponse } from "next/server";
import { ensureDefaultWorkspace } from "@/lib/persistence";
import { isServiceRoleConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  createWorkspaceWebhookKey,
  listWorkspaceWebhookKeys,
  revokeWorkspaceWebhookKey,
} from "@/lib/webhook-keys";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      serviceRoleConfigured: false,
      keys: [],
    });
  }

  try {
    const { supabase, userId, email } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }

    const workspace = await ensureDefaultWorkspace(supabase, userId, email);
    const keys = await listWorkspaceWebhookKeys(supabase, workspace.id);

    return NextResponse.json({
      configured: true,
      serviceRoleConfigured: isServiceRoleConfigured(),
      keys,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load webhook keys";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }

  try {
    const { supabase, userId, email } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as { label?: string };
    const workspace = await ensureDefaultWorkspace(supabase, userId, email);
    const { record, plaintextSecret } = await createWorkspaceWebhookKey(supabase, {
      workspaceId: workspace.id,
      ownerUserId: userId,
      label: typeof body.label === "string" ? body.label : undefined,
    });

    return NextResponse.json(
      {
        key: record,
        plaintextSecret,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create webhook key";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }

  try {
    const { supabase, userId, email } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }

    const url = new URL(request.url);
    let keyId = url.searchParams.get("id")?.trim() || "";
    if (!keyId) {
      const body = (await request.json().catch(() => ({}))) as { id?: string };
      keyId = typeof body.id === "string" ? body.id.trim() : "";
    }

    if (!keyId) {
      return NextResponse.json({ error: "Missing webhook key id" }, { status: 400 });
    }

    const workspace = await ensureDefaultWorkspace(supabase, userId, email);
    await revokeWorkspaceWebhookKey(supabase, { keyId, workspaceId: workspace.id });

    return NextResponse.json({ ok: true, id: keyId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to revoke webhook key";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
