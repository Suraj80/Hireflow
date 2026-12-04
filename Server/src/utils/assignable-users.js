const ASSIGNABLE_STAFF_ROLES = ["admin", "recruiter"];

const assignableStaffUserFilter = () => ({
  role: { $in: ASSIGNABLE_STAFF_ROLES },
  isActive: { $ne: false },
});

const isAssignableStaffUser = (user) =>
  Boolean(user) &&
  user.isActive !== false &&
  ASSIGNABLE_STAFF_ROLES.includes(String(user.role || "").trim().toLowerCase());

module.exports = {
  ASSIGNABLE_STAFF_ROLES,
  assignableStaffUserFilter,
  isAssignableStaffUser,
};