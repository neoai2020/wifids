type AuthUser = {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  created_at?: string;
  last_sign_in_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

export type SupportUser = {
  id: string;
  email: string;
  name: string;
  createdAt: string | null;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  profile: Record<string, unknown> | null;
};

export type SupportUserPage = {
  users: SupportUser[];
  page: number;
  perPage: number;
  hasMore: boolean;
};

const MAX_PER_PAGE = 200;
const MAX_SEARCH_PAGES = 100;

function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  }
  return { url, key };
}

function authHeaders(key: string) {
  return {
    Authorization: `Bearer ${key}`,
    apikey: key,
    "Content-Type": "application/json",
  };
}

function pickName(user: AuthUser): string {
  const meta = user.user_metadata ?? {};
  const candidates = [meta.full_name, meta.name, meta.first_name];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function toSupportUser(user: AuthUser, profile: Record<string, unknown> | null = null): SupportUser {
  return {
    id: user.id,
    email: user.email ?? "",
    name: pickName(user),
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    profile,
  };
}

async function fetchProfile(
  url: string,
  key: string,
  userId: string
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${url}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=*`, {
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Record<string, unknown>[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

async function listAuthUsersPage(
  url: string,
  key: string,
  page: number,
  perPage: number
): Promise<AuthUser[]> {
  const res = await fetch(
    `${url}/auth/v1/admin/users?page=${page}&per_page=${perPage}`,
    { headers: authHeaders(key), cache: "no-store" }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { msg?: string; message?: string } | null;
    throw new Error(body?.msg || body?.message || `Auth list failed with HTTP ${res.status}.`);
  }
  const payload = (await res.json()) as { users?: AuthUser[] };
  return payload.users ?? [];
}

async function findAuthUserByEmail(
  url: string,
  key: string,
  email: string
): Promise<AuthUser | null> {
  const res = await fetch(
    `${url}/auth/v1/admin/users?email=${encodeURIComponent(email)}`,
    { headers: authHeaders(key), cache: "no-store" }
  );
  if (!res.ok) return null;
  const payload = (await res.json()) as { users?: AuthUser[]; user?: AuthUser };
  if (payload.user?.id) return payload.user;
  return payload.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
}

export async function listUsers(page = 1, perPage = 100): Promise<SupportUserPage> {
  const safePage = Math.max(1, Math.floor(page) || 1);
  const safePerPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(perPage) || 100));
  const { url, key } = authConfig();
  const users = await listAuthUsersPage(url, key, safePage, safePerPage);
  return {
    users: users.map((user) => toSupportUser(user)),
    page: safePage,
    perPage: safePerPage,
    hasMore: users.length >= safePerPage,
  };
}

/** @deprecated Prefer listUsers — kept for older callers. */
export async function listNewestUsers(limit = 100): Promise<SupportUser[]> {
  const page = await listUsers(1, Math.min(MAX_PER_PAGE, Math.max(1, limit)));
  return page.users;
}

export async function searchUsers(query: string, limit = 100): Promise<SupportUser[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return [];

  const { url, key } = authConfig();
  const matches = new Map<string, AuthUser>();
  const safeLimit = Math.min(500, Math.max(1, limit));

  if (q.includes("@")) {
    const exact = await findAuthUserByEmail(url, key, q);
    if (exact) matches.set(exact.id, exact);
  }

  for (let page = 1; page <= MAX_SEARCH_PAGES && matches.size < safeLimit; page++) {
    const users = await listAuthUsersPage(url, key, page, MAX_PER_PAGE);
    if (!users.length) break;
    for (const user of users) {
      const email = (user.email ?? "").toLowerCase();
      const name = pickName(user).toLowerCase();
      if (email.includes(q) || name.includes(q)) {
        matches.set(user.id, user);
        if (matches.size >= safeLimit) break;
      }
    }
    if (users.length < MAX_PER_PAGE) break;
  }

  return Array.from(matches.values())
    .slice(0, safeLimit)
    .map((user) => toSupportUser(user));
}

export async function getUser(userId: string): Promise<SupportUser | null> {
  const { url, key } = authConfig();
  const res = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: authHeaders(key),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { msg?: string; message?: string } | null;
    throw new Error(body?.msg || body?.message || `Auth get failed with HTTP ${res.status}.`);
  }
  const user = (await res.json()) as AuthUser;
  const profile = await fetchProfile(url, key, user.id);
  return toSupportUser(user, profile);
}

export async function setPassword(userId: string, password: string): Promise<SupportUser> {
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  const { url, key } = authConfig();
  const res = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: authHeaders(key),
    body: JSON.stringify({ password }),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { msg?: string; message?: string } | null;
    throw new Error(body?.msg || body?.message || `Password update failed with HTTP ${res.status}.`);
  }
  const user = (await res.json()) as AuthUser;
  const profile = await fetchProfile(url, key, user.id);
  return toSupportUser(user, profile);
}
