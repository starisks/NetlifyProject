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
  if (event.httpMethod !== "GET") {
    return json(405, { error: "Method not allowed" });
  }

  try {
    const env = readEnv();
    const token = getBearerToken(event);
    if (!token) return json(401, { error: "Missing auth token" });

    const user = await getAuthenticatedUser(token, env);
    if (!user) return json(401, { error: "Invalid auth token" });

    const profileResponse = await fetch(
      `${env.SUPABASE_URL}/rest/v1/profiles?select=display_name,role&id=eq.${encodeURIComponent(user.id)}&limit=1`,
      {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      },
    );

    let profiles = profileResponse.ok ? await profileResponse.json() : [];
    if (!profiles.length) {
      const fallbackName = user.user_metadata?.full_name || user.email?.split("@")?.[0] || null;
      await fetch(`${env.SUPABASE_URL}/rest/v1/profiles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify([
          {
            id: user.id,
            email: user.email,
            display_name: fallbackName,
            role: "user",
          },
        ]),
      });
      profiles = [
        {
          display_name: fallbackName,
          role: "user",
        },
      ];
    }
    const profile = profiles[0] || {};

    return json(200, {
      user: {
        id: user.id,
        email: user.email,
        fullName: profile.display_name || user.user_metadata?.full_name || null,
        role: profile.role || "user",
      },
    });
  } catch (error) {
    return json(500, { error: error.message || "Unexpected server error" });
  }
}
