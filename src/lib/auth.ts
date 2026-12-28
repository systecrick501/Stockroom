import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getIdentity } from "../../cursor/identity";
import {
  acceptedIdentity,
  isSelfHostedAuth,
  resolveSessionViewer,
  resolveViewer,
  type Viewer,
} from "./request-auth";

export {
  ROLE_LABELS,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  acceptedIdentity,
  authorize,
  can,
  clearSessionCookieHeader,
  countActiveAdmins,
  countActivePasswordAdmins,
  createSession,
  deleteSession,
  deleteUserSessions,
  errorResponse,
  isCrossSite,
  isSelfHostedAuth,
  json,
  readCookie,
  resolveSessionViewer,
  resolveViewer,
  sessionCookieHeader,
  type Permission,
  type Role,
  type Viewer,
} from "./request-auth";

/** The signed-in viewer for a server component, or null when nobody is signed in. */
export const currentViewer = cache(async (): Promise<Viewer | null> => {
  const hdrs = await headers();
  if (isSelfHostedAuth()) {
    return resolveSessionViewer(hdrs.get("cookie"));
  }
  const identity = acceptedIdentity(await getIdentity(hdrs));
  if (!identity) return null;
  return resolveViewer(identity);
});

/** For pages. With nobody signed in or a deactivated account, the root layout shows a notice in place of the page. */
export async function pageViewer(): Promise<Viewer> {
  const viewer = await currentViewer();
  if (!viewer || !viewer.active) notFound();
  if (viewer.mustChangePassword) notFound();
  return viewer;
}
