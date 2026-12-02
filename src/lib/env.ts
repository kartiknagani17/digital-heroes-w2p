/**
 * Centralised environment access. Public values are inlined at build time;
 * secrets are only read on the server.
 */

/**
 * Absolute site URL used in emails and payment return links. On Vercel, if
 * NEXT_PUBLIC_SITE_URL is missing (or still points at localhost), fall back to
 * the production domain Vercel injects, so customers never get localhost links.
 */
function siteUrl() {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const onVercel = Boolean(process.env.VERCEL);
  if (configured && !(onVercel && /localhost|127\.0\.0\.1/.test(configured))) return configured;
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (onVercel && vercelHost) return `https://${vercelHost}`;
  return configured || "http://localhost:3000";
}

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  siteUrl: siteUrl(),
};

export const serverEnv = () => ({
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
  resendApiKey: process.env.RESEND_API_KEY ?? "",
  brevoApiKey: process.env.BREVO_API_KEY ?? "",
  emailFrom: process.env.EMAIL_FROM ?? "Digital Heroes Print <onboarding@resend.dev>",
  adminNotifyEmail: process.env.ADMIN_NOTIFY_EMAIL ?? "",
});

export const paymentsMode = (): "stripe" | "simulated" => (process.env.STRIPE_SECRET_KEY ? "stripe" : "simulated");

/** True when the Stripe key is a test-mode / sandbox key (no real money moves). */
export const stripeTestMode = () => /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? "");
