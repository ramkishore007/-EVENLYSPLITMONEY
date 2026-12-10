/**
 * Role-based access control for the admin dashboard.
 *   support    → read-only (look up users, groups, transactions; view reports & audit log)
 *   admin      → + suspend/reactivate users, force logout, edit profiles, record payouts, export data
 *   superadmin → + delete users, manage admin accounts
 */
const READ = ['stats:read', 'users:read', 'groups:read', 'transactions:read', 'payouts:read', 'reports:read', 'audit:read'];
const ADMIN = [...READ, 'users:suspend', 'users:logout', 'users:edit', 'payouts:manage', 'transactions:export', 'reports:export'];
const SUPER = [...ADMIN, 'users:delete', 'admins:manage'];

const MATRIX = { support: new Set(READ), admin: new Set(ADMIN), superadmin: new Set(SUPER) };
const ALL_PERMISSIONS = SUPER;

const can = (role, permission) => !!(MATRIX[role] && MATRIX[role].has(permission));
const permissionsFor = (role) => [...(MATRIX[role] || [])];

module.exports = { can, permissionsFor, ALL_PERMISSIONS, ROLES: Object.keys(MATRIX) };
