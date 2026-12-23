"use client";

import { KeyRound, Trash2, UserCheck, UserPlus, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/roles";
import { api } from "./api";
import { Badge } from "./ui";

export type AccountItem = {
  id: number;
  name: string;
  email: string;
  kind: string;
  role: Role;
  active: boolean;
  has_password: boolean;
  last_seen_label: string;
};

export type AccountInviteItem = {
  id: number;
  email: string;
  name: string;
  role: Role;
  created_by_name: string;
  created_at_label: string;
};

export function AccountRoleSelect({
  userId,
  role,
  disabled,
  allowAdmin = true,
}: {
  userId: number;
  role: Role;
  disabled?: boolean;
  allowAdmin?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState<Role>(role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <select
        aria-label="Role"
        className="input w-44 py-1.5"
        value={value}
        disabled={disabled || saving}
        onChange={async (e) => {
          const next = e.target.value as Role;
          const prev = value;
          setValue(next);
          setSaving(true);
          setError(null);
          try {
            await api(`/api/users/${userId}`, "PATCH", { role: next });
            router.refresh();
          } catch (err) {
            setValue(prev);
            setError((err as Error).message);
          } finally {
            setSaving(false);
          }
        }}
      >
        {ROLES.filter((r) => allowAdmin || r !== "admin").map((r) => (
          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function PreassignAccountForm({ selfHosted = false }: { selfHosted?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("technician");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError(null);
        setNotice(null);
        try {
          const payload: Record<string, unknown> = { email, name, role };
          if (selfHosted && password) payload.password = password;
          const result = await api<{ kind: "user" | "invite" | "created"; role: Role }>(
            "/api/accounts",
            "POST",
            payload,
          );
          const cleanEmail = email.trim().toLowerCase();
          setNotice(
            result.kind === "created"
              ? `Created ${ROLE_LABELS[result.role]} account for ${cleanEmail}. They must set a new password the first time they sign in.`
              : result.kind === "user"
                ? `Updated existing account ${cleanEmail} to ${ROLE_LABELS[result.role]}.`
                : `Saved ${ROLE_LABELS[result.role]} role for ${cleanEmail}. It applies automatically on first sign-in.`,
          );
          setEmail("");
          setName("");
          setPassword("");
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <div className={selfHosted ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-3"}>
        <div>
          <label className="field-label" htmlFor="acct-email">Email</label>
          <input
            id="acct-email"
            type="email"
            required
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tech@company.com"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="acct-name">Name (optional)</label>
          <input
            id="acct-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alex Rivera"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="acct-role">Role</label>
          <select
            id="acct-role"
            className="input"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
        </div>
        {selfHosted && (
          <div>
            <label className="field-label" htmlFor="acct-password">Password</label>
            <input
              id="acct-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </div>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
      <button className="btn-primary" disabled={saving}>
        <UserPlus className="h-4 w-4" />
        {saving ? "Saving…" : selfHosted ? "Create account" : "Assign role"}
      </button>
    </form>
  );
}

export function AccountsTable({
  accounts,
  viewerId,
  selfHosted = false,
}: {
  accounts: AccountItem[];
  viewerId: number;
  selfHosted?: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [resetId, setResetId] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function toggleActive(account: AccountItem) {
    setBusyId(account.id);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/users/${account.id}`, "PATCH", { active: !account.active });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function savePassword(account: AccountItem) {
    setBusyId(account.id);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/users/${account.id}`, "PATCH", { password: newPassword });
      setResetId(null);
      setNewPassword("");
      setNotice(
        `Updated password for ${account.email || account.name}. Existing sessions were signed out, and they must set a new password the next time they sign in.`,
      );
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      {error && <p role="alert" className="px-5 pt-3 text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="px-5 pt-3 text-sm text-emerald-700">{notice}</p>}
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Status</th>
              <th>Last seen</th>
              <th>Role</th>
              <th className="text-right">Access</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => {
              const isSelf = account.id === viewerId;
              const isResetting = resetId === account.id;
              return (
                <tr key={account.id} className={account.active ? "" : "opacity-65"}>
                  <td>
                    <div className="font-medium text-slate-900">
                      {account.name}
                      {isSelf && <span className="ml-2 text-xs text-slate-400">(you)</span>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {account.email || (account.kind === "key" ? "API key" : "—")}
                    </div>
                    {isResetting && (
                      <form
                        className="mt-2 flex flex-wrap items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void savePassword(account);
                        }}
                      >
                        <input
                          type="password"
                          autoComplete="new-password"
                          minLength={8}
                          required
                          className="input w-48 py-1 text-xs"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="New password (8+ chars)"
                        />
                        <button type="submit" className="btn-primary py-1 text-xs" disabled={busyId === account.id}>
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn-ghost py-1 text-xs"
                          onClick={() => {
                            setResetId(null);
                            setNewPassword("");
                          }}
                        >
                          Cancel
                        </button>
                      </form>
                    )}
                  </td>
                  <td>
                    <Badge tone={account.active ? "green" : "red"}>
                      {account.active ? "Active" : "Deactivated"}
                    </Badge>
                  </td>
                  <td className="text-slate-500">{account.last_seen_label}</td>
                  <td>
                    <AccountRoleSelect
                      userId={account.id}
                      role={account.role}
                      allowAdmin={account.kind !== "key"}
                    />
                  </td>
                  <td className="text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      {selfHosted && account.kind === "person" && (
                        <button
                          type="button"
                          className="btn-ghost text-slate-600 hover:bg-slate-100"
                          disabled={busyId === account.id}
                          onClick={() => {
                            setResetId(isResetting ? null : account.id);
                            setNewPassword("");
                            setError(null);
                            setNotice(null);
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          {account.has_password ? "Reset password" : "Set password"}
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          type="button"
                          className={account.active ? "btn-ghost text-rose-600 hover:bg-rose-50" : "btn-secondary"}
                          disabled={busyId === account.id}
                          onClick={() => void toggleActive(account)}
                        >
                          {account.active ? (
                            <>
                              <UserX className="h-3.5 w-3.5" /> Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" /> Restore
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PendingAccountsTable({ invites }: { invites: AccountInviteItem[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (invites.length === 0) {
    return (
      <p className="px-5 py-6 text-sm text-slate-500">
        No pre-assigned accounts waiting for first sign-in.
      </p>
    );
  }

  return (
    <div>
      {error && <p role="alert" className="px-5 pt-3 text-sm text-rose-700">{error}</p>}
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>Added</th>
              <th className="text-right">Remove</th>
            </tr>
          </thead>
          <tbody>
            {invites.map((invite) => (
              <tr key={invite.id}>
                <td>
                  <div className="font-medium text-slate-900">{invite.email}</div>
                  {invite.name && <div className="text-xs text-slate-500">{invite.name}</div>}
                </td>
                <td>
                  <select
                    aria-label={`Role for ${invite.email}`}
                    className="input w-44 py-1.5"
                    defaultValue={invite.role}
                    disabled={busyId === invite.id}
                    onChange={async (e) => {
                      const next = e.target.value as Role;
                      setBusyId(invite.id);
                      setError(null);
                      try {
                        await api(`/api/accounts/${invite.id}`, "PATCH", { role: next });
                        router.refresh();
                      } catch (err) {
                        setError((err as Error).message);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </td>
                <td className="text-xs text-slate-500">
                  {invite.created_at_label}
                  {invite.created_by_name ? ` · by ${invite.created_by_name}` : ""}
                </td>
                <td className="text-right">
                  <button
                    type="button"
                    className="btn-ghost text-rose-600 hover:bg-rose-50"
                    aria-label={`Remove ${invite.email}`}
                    disabled={busyId === invite.id}
                    onClick={async () => {
                      setBusyId(invite.id);
                      setError(null);
                      try {
                        await api(`/api/accounts/${invite.id}`, "DELETE");
                        router.refresh();
                      } catch (err) {
                        setError((err as Error).message);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
