import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { canChangeMemberStatus } from "@/lib/member-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  try {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "Sesión requerida." }, 401);

    const body = await req.json().catch(() => null);
    const org = typeof body?.organizationId === "string" ? body.organizationId : "";
    const uid = typeof body?.userId === "string" ? body.userId : "";
    const active = body?.active;
    if (!UUID.test(org) || !UUID.test(uid) || typeof active !== "boolean") {
      return json({ error: "Datos no válidos." }, 400);
    }

    const url = process.env.CBDEVS_CENTRAL_SUPABASE_URL;
    const key = process.env.CBDEVS_CENTRAL_SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return json({ error: "Backend central no configurado." }, 503);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) return json({ error: "Sesión inválida." }, 401);

    const { data: caller, error: callerError } = await db.from("organization_members")
      .select("role,status").eq("organization_id", org).eq("user_id", user.id).eq("status", "active").maybeSingle();
    if (callerError) throw callerError;
    if (!caller || !["owner", "admin"].includes(caller.role)) return json({ error: "Permisos insuficientes." }, 403);

    const { data: app, error: appError } = await db.from("organization_apps").select("enabled")
      .eq("organization_id", org).eq("app_key", "admin").maybeSingle();
    if (appError || !app?.enabled) return json({ error: "CBDEVS Admin no está habilitado para esta organización." }, 403);

    const { data: target, error: targetError } = await db.from("organization_members")
      .select("role,status").eq("organization_id", org).eq("user_id", uid).maybeSingle();
    if (targetError) throw targetError;
    if (!target) return json({ error: "El miembro no existe en esta organización." }, 404);

    const decision = canChangeMemberStatus({ callerRole: caller.role, targetRole: target.role, isSelf: uid === user.id, active });
    if (!decision.ok) return json({ error: decision.error }, decision.status);

    const nextStatus = active ? "active" : "suspended";
    if (target.status === nextStatus) return json({ ok: true });

    const { error: updateError } = await db.from("organization_members")
      .update({ status: nextStatus }).eq("organization_id", org).eq("user_id", uid);
    if (updateError) throw updateError;

    // Audit rows are written with the server key so clients cannot forge history.
    const { error: auditError } = await db.from("audit_logs").insert({
      organization_id: org, actor_user_id: user.id, app_key: "admin",
      action: active ? "team.member.activate" : "team.member.suspend",
      resource_type: "organization_members", resource_id: uid,
      metadata: { previous_status: target.status, role: target.role },
    });
    if (auditError) console.error("[ADMIN_MEMBER_STATUS_AUDIT_FAILED]", auditError.code);

    return json({ ok: true });
  } catch (e) {
    console.error("[ADMIN_MEMBER_STATUS_FAILED]", e instanceof Error ? e.message : "unknown");
    return json({ error: "No se pudo cambiar el estado." }, 500);
  }
}
