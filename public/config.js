// Set public Supabase project values for the browser client.
// The anon key is public by design, but service-role keys must never be exposed here.
window.CUBING_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  siteUrl: window.location.origin,
};
