export type Role = "admin" | "inventory_manager" | "technician" | "viewer";

export const ROLES: readonly Role[] = ["admin", "inventory_manager", "technician", "viewer"] as const;

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  inventory_manager: "Inventory Manager",
  technician: "Technician",
  viewer: "Read-only",
};

export const ROLE_HELP: Record<Role, string> = {
  admin: "Full access, including accounts and roles, settings, company mappings, and HaloPSA / NinjaOne integrations.",
  inventory_manager: "Manage stock items, stock movements, categories, locations, customers, customer assets, and checkouts.",
  technician: "Run checkout and check-in, transfer stock between the warehouse and a car, restock a car, consolidate car stock, and create or update customer assets (devices). Cannot create or edit stock items.",
  viewer: "View inventory, print labels, and export reports. No changes.",
};

export type Permission =
  | "view"
  | "checkout"
  | "manage_assets"
  | "manage_items"
  | "manage_customers"
  | "manage_taxonomy"
  | "admin";

const PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: ["view", "checkout", "manage_assets", "manage_items", "manage_customers", "manage_taxonomy", "admin"],
  inventory_manager: ["view", "checkout", "manage_assets", "manage_items", "manage_customers", "manage_taxonomy"],
  technician: ["view", "checkout", "manage_assets"],
  viewer: ["view"],
};

export const PERMISSION_MESSAGES: Record<Permission, string> = {
  view: "Sign in required.",
  checkout: "This needs the Technician, Inventory Manager, or Admin role.",
  manage_assets: "This needs the Technician, Inventory Manager, or Admin role.",
  manage_items: "Technicians cannot create or edit stock items. This needs the Inventory Manager or Admin role.",
  manage_customers: "This needs the Inventory Manager or Admin role.",
  manage_taxonomy: "This needs the Inventory Manager or Admin role.",
  admin: "This needs the Admin role.",
};

/** Maps legacy 'staff' rows from earlier migrations to Inventory Manager. */
export function normalizeRole(raw: string | null | undefined): Role {
  if (raw === "admin" || raw === "inventory_manager" || raw === "technician" || raw === "viewer") return raw;
  if (raw === "staff") return "inventory_manager";
  return "viewer";
}

export function roleCan(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length >= 3 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
