type RequestProfile = {
  role: string;
  admin_role?: string | null;
  account_status?: string;
  must_change_password?: boolean;
};

export function canManageRequests(profile?: RequestProfile | null) {
  if (!profile || profile.account_status !== "active" || profile.must_change_password !== false) return false;
  return (profile.role === "administrator" && profile.admin_role === "super_administrator") ||
    (profile.role === "staff_administrator" && profile.admin_role === "registrar");
}
