export type MemberRole = "owner" | "admin" | "manager" | "member" | "viewer" | string;

export type MemberStatusDecision =
  | { ok: true }
  | { ok: false; status: 400 | 403; error: string };

/**
 * Who may activate/suspend a team member. Mirrors the account-creation rule
 * (only the owner may create administrators): owners and admins manage staff,
 * but only an owner may change the status of another owner or admin.
 */
export function canChangeMemberStatus(input: {
  callerRole: MemberRole;
  targetRole: MemberRole;
  isSelf: boolean;
  active: boolean;
}): MemberStatusDecision {
  const { callerRole, targetRole, isSelf, active } = input;
  if (callerRole !== "owner" && callerRole !== "admin") {
    return { ok: false, status: 403, error: "Permisos insuficientes." };
  }
  if (isSelf && !active) {
    return { ok: false, status: 400, error: "No puedes desactivar tu propia cuenta desde aquí." };
  }
  if ((targetRole === "owner" || targetRole === "admin") && callerRole !== "owner") {
    return { ok: false, status: 403, error: "Solo el propietario puede cambiar el estado de un administrador o propietario." };
  }
  return { ok: true };
}
