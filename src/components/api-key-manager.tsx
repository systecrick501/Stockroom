"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { api } from "./api";

type AccountOption = { id: number; name: string; email: string; role: Role; active: boolean };

type ApiKeyRecord = {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  user_role: Role;
  name: string;
  key_prefix: string;
  created_by_name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export function ApiKeyManager({
  accounts,
  keys,
}: {
  accounts: AccountOption[];
  keys: ApiKeyRecord[];
}) {
  const router = useRouter();
  const activeAccounts = accounts.filter((account) => account.active);
  const [userId, setUserId] = useState(String(activeAccounts[0]?.id ?? ""));
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function createKey(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api<{ key: string }>("/api/api-keys", "POST", {
        user_id: Number(userId),
        name,
      });
      setCreatedKey(result.key);
      setName("");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: number, label: string) {
    if (!confirm(`Revoke ${label}? It will stop working immediately.`)) return;
    setError(null);
    try {
      await api(`/api/api-keys/${id}`, "DELETE");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Each key belongs to a Stockroom account and uses that account&apos;s role. A Read-only key can read inventory
        and cannot change data. The full key is shown once.
      </p>

      {createdKey && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3" role="status">
          <p className="text-sm font-medium text-amber-900">Copy this key now. Stockroom will not show it again.</p>
          <code className="mt-2 block break-all rounded bg-white px-2 py-1.5 font-mono text-xs text-slate-800">{createdKey}</code>
          <button
            type="button"
            className="btn-secondary mt-2"
            onClick={() => {
              void navigator.clipboard.writeText(createdKey);
            }}
          >
            Copy key
          </button>
        </div>
      )}

      <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={createKey}>
        <div>
          <label className="field-label" htmlFor="api-key-user">Account</label>
          <select
            id="api-key-user"
            className="input"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            required
          >
            {activeAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name || account.email} · {ROLE_LABELS[account.role]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="api-key-name">Key name</label>
          <input
            id="api-key-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Grok bot"
            maxLength={80}
            required
          />
        </div>
        <div className="flex items-end">
          <button className="btn-primary" disabled={busy || activeAccounts.length === 0}>
            {busy ? "Creating…" : "Create key"}
          </button>
        </div>
      </form>

      {keys.length === 0 ? (
        <p className="text-sm text-slate-500">No API keys yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Account</th>
                <th>Prefix</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key.id} className={key.revoked_at ? "opacity-60" : ""}>
                  <td>
                    <div className="font-medium">{key.name}</div>
                    {key.revoked_at && <div className="text-xs text-rose-600">Revoked</div>}
                  </td>
                  <td>
                    <div>{key.user_name || key.user_email}</div>
                    <div className="text-xs text-slate-500">{ROLE_LABELS[key.user_role]}</div>
                  </td>
                  <td className="font-mono text-xs">{key.key_prefix}…</td>
                  <td className="text-slate-500">{key.created_at.slice(0, 10)}</td>
                  <td>
                    {!key.revoked_at && (
                      <button
                        type="button"
                        className="btn-danger py-1.5"
                        onClick={() => void revoke(key.id, key.name)}
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
    </div>
  );
}
