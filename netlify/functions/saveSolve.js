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

    const body = JSON.parse(event.body || "{}");
    const cubeType = body.cubeType;
    const timeMs = Number(body.timeMs);
    const createdAt = body.createdAt || new Date().toISOString();

    if (!["2x2", "3x3", "4x4"].includes(cubeType)) {
      return json(400, { error: "Invalid cube type" });
    }

    if (!Number.isFinite(timeMs) || timeMs <= 0 || timeMs > 10 * 60 * 1000) {
      return json(400, { error: "Invalid solve time" });
    }

    await fetch(`${env.SUPABASE_URL}/rest/v1/profiles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify([
        {
          id: user.id,
          email: user.email,
          display_name: user.user_metadata?.full_name || user.email?.split("@")?.[0] || null,
          role: "user",
        },
      ]),
    });

    const response = await fetch(`${env.SUPABASE_URL}/rest/v1/solves`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify([
        {
          user_id: user.id,
          cube_type: cubeType,
          time_ms: Math.round(timeMs),
          created_at: createdAt,
        },
      ]),
    });

    if (!response.ok) {
      const text = await response.text();
      return json(500, { error: `Failed to save solve: ${text}` });
    }

    const saved = await response.json();
    return json(200, { solve: saved?.[0] || null });
  } catch (error) {
    return json(500, { error: error.message || "Unexpected server error" });
  }
}
