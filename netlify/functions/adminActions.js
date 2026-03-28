const json = (statusCode, payload) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});

function readEnv() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing required Supabase environment variables.");
  }
  return { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY };
}

function getBearerToken(event) {
  const raw = event.headers?.authorization || event.headers?.Authorization || "";
  if (!raw.startsWith("Bearer ")) return null;
  return raw.slice(7);
}

async function getAuthenticatedUser(token, env) {
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) return null;
  return response.json();
}

async function ensureAdmin(userId, env) {
  const response = await fetch(
    `${env.SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(userId)}&limit=1`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    },
  );

  if (!response.ok) return false;
  const rows = await response.json();
  return rows?.[0]?.role === "admin";
}

function normalizeSolves(rows) {
  return rows.map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles || {};
    return {
      time_ms: row.time_ms,
      cube_type: row.cube_type,
      created_at: row.created_at,
      display_name: profile?.display_name || null,
      email: profile?.email || null,
    };
  });
}

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  try {
    const env = readEnv();
    const token = getBearerToken(event);
    if (!token) return json(401, { error: "Missing auth token" });

    const user = await getAuthenticatedUser(token, env);
    if (!user) return json(401, { error: "Invalid auth token" });

    const isAdmin = await ensureAdmin(user.id, env);
    if (!isAdmin) return json(403, { error: "Admin role required" });

    const body = JSON.parse(event.body || "{}");
    const action = body.action;

    if (action === "listUsers") {
      const response = await fetch(
        `${env.SUPABASE_URL}/rest/v1/profiles?select=id,display_name,email,role&order=created_at.desc&limit=500`,
        {
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        },
      );
      if (!response.ok) return json(500, { error: "Failed to load users" });
      return json(200, { users: await response.json() });
    }

    if (action === "listSolves") {
      const response = await fetch(
        `${env.SUPABASE_URL}/rest/v1/solves?select=time_ms,cube_type,created_at,profiles!inner(display_name,email)&order=created_at.desc&limit=500`,
        {
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        },
      );
      if (!response.ok) return json(500, { error: "Failed to load solves" });
      const solves = normalizeSolves(await response.json());
      return json(200, { solves });
    }

    if (action === "deleteUser") {
      const targetUserId = String(body.userId || "").trim();
      if (!targetUserId) return json(400, { error: "Missing userId" });
      if (targetUserId === user.id) return json(400, { error: "Cannot delete own admin account" });

      const deleteSolves = await fetch(
        `${env.SUPABASE_URL}/rest/v1/solves?user_id=eq.${encodeURIComponent(targetUserId)}`,
        {
          method: "DELETE",
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        },
      );

      if (!deleteSolves.ok) {
        return json(500, { error: "Failed to delete user solves" });
      }

      const deleteProfile = await fetch(
        `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(targetUserId)}`,
        {
          method: "DELETE",
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          },
        },
      );

      if (!deleteProfile.ok) {
        return json(500, { error: "Failed to delete user profile" });
      }

      await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(targetUserId)}`, {
        method: "DELETE",
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      });

      return json(200, { success: true });
    }

    return json(400, { error: "Unsupported action" });
  } catch (error) {
    return json(500, { error: error.message || "Unexpected server error" });
  }
}
