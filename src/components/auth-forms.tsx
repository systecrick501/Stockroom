"use client";

import { KeyRound, LogIn, LogOut, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { api } from "./api";

export function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="mt-6 space-y-4 text-left"
      onSubmit={async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setError(null);
        try {
          await api("/api/auth/login", "POST", { email, password });
          window.location.reload();
        } catch (err) {
          setError((err as Error).message);
          setSubmitting(false);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor="login-email">Email</label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
        />
      </div>
      <div>
        <label className="field-label" htmlFor="login-password">Password</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          required
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button type="submit" className="btn-primary w-full justify-center" disabled={submitting}>
        <LogIn className="h-4 w-4" />
        {submitting ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export function FirstAdminSetupForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="mt-6 space-y-4 text-left"
      onSubmit={async (e) => {
        e.preventDefault();
        if (password !== confirm) {
          setError("Passwords do not match");
          return;
        }
        setSubmitting(true);
        setError(null);
        try {
          await api("/api/auth/setup", "POST", { name, email, password });
          window.location.reload();
        } catch (err) {
          setError((err as Error).message);
          setSubmitting(false);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor="setup-name">Name</label>
        <input
          id="setup-name"
          autoComplete="name"
          required
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Admin name"
        />
      </div>
      <div>
        <label className="field-label" htmlFor="setup-email">Email</label>
        <input
          id="setup-email"
          type="email"
          autoComplete="email"
          required
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@company.com"
        />
      </div>
      <div>
        <label className="field-label" htmlFor="setup-password">Password</label>
        <input
          id="setup-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
      </div>
      <div>
        <label className="field-label" htmlFor="setup-confirm">Confirm password</label>
        <input
          id="setup-confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="input"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Re-enter password"
        />
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button type="submit" className="btn-primary w-full justify-center" disabled={submitting}>
        <ShieldCheck className="h-4 w-4" />
        {submitting ? "Creating admin…" : "Create admin account"}
      </button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="mt-6 space-y-4 text-left"
      onSubmit={async (e) => {
        e.preventDefault();
        if (password !== confirm) {
          setError("Passwords do not match");
          return;
        }
        setSubmitting(true);
        setError(null);
        try {
          await api("/api/auth/password", "POST", { currentPassword, password });
          window.location.reload();
        } catch (err) {
          setError((err as Error).message);
          setSubmitting(false);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor="change-current">Current password</label>
        <input
          id="change-current"
          type="password"
          autoComplete="current-password"
          required
          className="input"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
      </div>
      <div>
        <label className="field-label" htmlFor="change-password">New password</label>
        <input
          id="change-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
      </div>
      <div>
        <label className="field-label" htmlFor="change-confirm">Confirm new password</label>
        <input
          id="change-confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="input"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Re-enter new password"
        />
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button type="submit" className="btn-primary w-full justify-center" disabled={submitting}>
        <KeyRound className="h-4 w-4" />
        {submitting ? "Saving password…" : "Save new password"}
      </button>
    </form>
  );
}

export function SignOutButton({ variant = "sidebar" }: { variant?: "sidebar" | "card" }) {
  const [busy, setBusy] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      await api("/api/auth/logout", "POST");
    } finally {
      window.location.reload();
    }
  }

  if (variant === "card") {
    return (
      <button
        type="button"
        className="btn-secondary mt-5 w-full justify-center"
        disabled={busy}
        onClick={() => void handleSignOut()}
      >
        <LogOut className="h-4 w-4" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
    );
  }

  return (
    <button
      type="button"
      className="mt-2 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
      disabled={busy}
      onClick={() => void handleSignOut()}
    >
      <LogOut className="h-3.5 w-3.5" />
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
