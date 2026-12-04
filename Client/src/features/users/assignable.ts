import { UserRole, UserSummary } from "@/features/candidates/types";

const ASSIGNABLE_STAFF_ROLES: UserRole[] = ["admin", "recruiter"];

export const isStaffAssignable = (user: Pick<UserSummary, "role">) =>
  ASSIGNABLE_STAFF_ROLES.includes(user.role);

export const filterStaffAssignable = <T extends Pick<UserSummary, "role">>(users: T[]) =>
  users.filter(isStaffAssignable);