import { describe, expect, it } from "vitest";
import { canChangeMemberStatus } from "@/lib/member-status";

const base = { isSelf: false, active: false };

describe("canChangeMemberStatus", () => {
  it("lets owners manage everyone except suspending themselves", () => {
    expect(canChangeMemberStatus({ ...base, callerRole: "owner", targetRole: "admin" }).ok).toBe(true);
    expect(canChangeMemberStatus({ ...base, callerRole: "owner", targetRole: "owner" }).ok).toBe(true);
    expect(canChangeMemberStatus({ ...base, callerRole: "owner", targetRole: "owner", isSelf: true })).toMatchObject({ ok: false, status: 400 });
  });

  it("lets admins manage staff but not other admins or owners", () => {
    expect(canChangeMemberStatus({ ...base, callerRole: "admin", targetRole: "manager" }).ok).toBe(true);
    expect(canChangeMemberStatus({ ...base, callerRole: "admin", targetRole: "admin" })).toMatchObject({ ok: false, status: 403 });
    expect(canChangeMemberStatus({ ...base, callerRole: "admin", targetRole: "owner" })).toMatchObject({ ok: false, status: 403 });
    expect(canChangeMemberStatus({ ...base, active: true, callerRole: "admin", targetRole: "admin" })).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects callers without a management role", () => {
    for (const callerRole of ["manager", "member", "viewer", ""]) {
      expect(canChangeMemberStatus({ ...base, callerRole, targetRole: "member" })).toMatchObject({ ok: false, status: 403 });
    }
  });

  it("allows re-activating yourself only if you could manage the role", () => {
    expect(canChangeMemberStatus({ callerRole: "owner", targetRole: "owner", isSelf: true, active: true }).ok).toBe(true);
  });
});
