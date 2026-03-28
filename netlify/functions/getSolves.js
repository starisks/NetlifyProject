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

function normalizeLeaderboardRows(rows) {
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
  if (event.httpMethod !== "GET") {
    return json(405, { error: "Method not allowed" });
  }

  try {
    const env = readEnv();
    const query = event.queryStringParameters || {};
    const scope = query.scope || "leaderboard";
    const cubeType = query.cubeType;

    if (scope === "mine") {
      const token = getBearerToken(event);
      if (!token) return json(401, { error: "Missing auth token" });

      const user = await getAuthenticatedUser(token, env);
      if (!user) return json(401, { error: "Invalid auth token" });

      let url = `${env.SUPABASE_URL}/rest/v1/solves?select=id,time_ms,cube_type,created_at&user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=100`;
      if (cubeType) {
        url += `&cube_type=eq.${encodeURIComponent(cubeType)}`;
      }

      const response = await fetch(url, {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      });

      if (!response.ok) {
        return json(500, { error: "Failed to read user solves" });
      }

      const solves = await response.json();
      return json(200, { solves });
    }

    let url = `${env.SUPABASE_URL}/rest/v1/solves?select=time_ms,cube_type,created_at,profiles!inner(display_name,email)&order=time_ms.asc&limit=200`;
    if (cubeType) {
      url += `&cube_type=eq.${encodeURIComponent(cubeType)}`;
    }

    const response = await fetch(url, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });

    if (!response.ok) {
      return json(500, { error: "Failed to read leaderboard" });
    }

    const rows = await response.json();
    return json(200, { solves: normalizeLeaderboardRows(rows) });
  } catch (error) {
    return json(500, { error: error.message || "Unexpected server error" });
  }
}
