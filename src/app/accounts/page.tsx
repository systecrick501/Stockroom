import {
  AccountsTable,
  PendingAccountsTable,
  PreassignAccountForm,
} from "@/components/accounts-manager";
import { Badge, Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { listAccountInvites, listAccounts } from "@/lib/accounts";
import { can, isSelfHostedAuth, pageViewer } from "@/lib/auth";
import { relativeTime } from "@/lib/format";
import { ROLE_HELP, ROLE_LABELS, ROLES } from "@/lib/roles";

export default async function AccountsPage() {
  const viewer = await pageViewer();
  const isAdmin = can(viewer, "admin");
  const selfHosted = isSelfHostedAuth();

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Accounts" description="Role-based access for Stockroom." />
        <ReadOnlyNotice message="Only admins can manage accounts and roles." />
      </>
    );
  }

  const [accounts, invites] = await Promise.all([listAccounts(), listAccountInvites()]);
  const counts = ROLES.map((role) => ({
    role,
    count: accounts.filter((a) => a.active && a.role === role).length,
  }));

  return (
    <>
      <PageHeader
        back={{ href: "/settings", label: "Settings" }}
        title="Accounts"
        description={
          selfHosted
            ? "Create accounts, assign roles, and reset passwords for self-hosted sign-in. New accounts and password resets must choose a new password on the next sign-in."
            : "Manage who can sign in and what each role can change. Sign-in is handled by Grok Build."
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {counts.map(({ role, count }) => (
          <div key={role} className="card p-4">
            <div className="text-xs font-medium text-slate-500">{ROLE_LABELS[role]}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{count}</div>
            <div className="mt-0.5 text-xs text-slate-500">active account{count === 1 ? "" : "s"}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card title={selfHosted ? "Add account" : "Add or pre-assign account"}>
            <p className="mb-4 text-sm text-slate-600">
              {selfHosted
                ? "Create a new Stockroom account with an email, role, and password, or update an existing account. They must set a new password the first time they sign in."
                : "Assign a role by email before a teammate signs in, or update an existing account's role right away. Unrecognized people who open the app start as Read-only."}
            </p>
            <PreassignAccountForm selfHosted={selfHosted} />
          </Card>

          <Card title={`Accounts (${accounts.length})`} padded={false}>
            <AccountsTable
              viewerId={viewer.id}
              selfHosted={selfHosted}
              accounts={accounts.map((a) => ({
                id: a.id,
                name: a.name,
                email: a.email,
                kind: a.kind,
                role: a.role,
                active: a.active,
                has_password: a.has_password,
                last_seen_label: relativeTime(a.last_seen_at),
              }))}
            />
          </Card>

          {(!selfHosted || invites.length > 0) && (
            <Card title={`Pre-assigned accounts (${invites.length})`} padded={false}>
              <PendingAccountsTable
                invites={invites.map((i) => ({
                  id: i.id,
                  email: i.email,
                  name: i.name,
                  role: i.role,
                  created_by_name: i.created_by_name,
                  created_at_label: relativeTime(i.created_at),
                }))}
              />
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Role permissions">
            <dl className="space-y-4">
              {ROLES.map((role) => (
                <div key={role} className="border-b border-slate-100 pb-3 last:border-b-0 last:pb-0">
                  <dt className="flex items-center gap-2">
                    <Badge tone={role === "admin" ? "indigo" : role === "inventory_manager" ? "green" : role === "technician" ? "amber" : "slate"}>
                      {ROLE_LABELS[role]}
                    </Badge>
                  </dt>
                  <dd className="mt-1.5 text-xs text-slate-600">{ROLE_HELP[role]}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
