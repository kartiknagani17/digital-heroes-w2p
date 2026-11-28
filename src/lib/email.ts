import "server-only";
/**
 * Email notifications (order updates, proof status, completion alerts).
 *
 * Provider is chosen from env: RESEND_API_KEY -> Resend, BREVO_API_KEY -> Brevo,
 * otherwise "log only". Every message is ALWAYS written to `notifications`, so
 * customers see the same updates in their dashboard inbox and admins have an
 * audit trail — even when the provider is unavailable.
 */
import { env, serverEnv } from "./env";
import { adminClient } from "./supabase/admin";

export type NotificationType =
  | "welcome"
  | "order_paid"
  | "proof_ready"
  | "proof_approved"
  | "changes_requested"
  | "status_update"
  | "files_ready"
  | "completed";

interface NotifyInput {
  to: string;
  subject: string;
  /** Plain-text body; paragraphs separated by blank lines. */
  text: string;
  type: NotificationType;
  userId?: string | null;
  orderId?: string | null;
  cta?: { label: string; path: string };
}

function html(input: NotifyInput) {
  const paras = input.text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.55">${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br/>")}</p>`)
    .join("");
  const cta = input.cta
    ? `<p style="margin:22px 0"><a href="${env.siteUrl}${input.cta.path}" style="background:#2563eb;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${input.cta.label}</a></p>`
    : "";
  return `<div style="background:#f1f3f9;padding:32px 12px;font-family:Helvetica,Arial,sans-serif;color:#141412">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e4e0d8">
    <div style="font-weight:800;letter-spacing:.08em;font-size:12px;color:#2563eb;margin-bottom:18px">DIGITAL HEROES · PRINT</div>
    <h1 style="font-size:20px;margin:0 0 16px">${input.subject}</h1>${paras}${cta}
    <p style="font-size:12px;color:#77736b;margin-top:26px">You're receiving this because you have an account at Digital Heroes Print.</p>
  </div></div>`;
}

/**
 * Reserved / example domains (RFC 2606 / 6761, plus the seed accounts' `.demo`)
 * can never receive mail. Sending to them only produces bounces, which damage
 * the sending domain's reputation — so they are logged, not sent.
 */
const UNDELIVERABLE = /\.(demo|test|example|invalid|localhost|local)$|@example\.(com|org|net)$/i;

/** POST with a short retry on rate limiting (Resend allows a few requests per second). */
async function postWithRetry(url: string, init: RequestInit, attempts = 3): Promise<Response> {
  for (let i = 1; ; i++) {
    const r = await fetch(url, init);
    if (r.status !== 429 || i >= attempts) return r;
    const wait = Number(r.headers.get("retry-after")) * 1000 || 600 * i;
    await new Promise((res) => setTimeout(res, Math.min(wait, 3000)));
  }
}

async function sendViaProvider(input: NotifyInput): Promise<{ provider: string; ref?: string; status: "sent" | "logged" | "failed"; error?: string }> {
  const cfg = serverEnv();
  try {
    if ((cfg.resendApiKey || cfg.brevoApiKey) && UNDELIVERABLE.test(input.to.trim())) {
      return { provider: "log", status: "logged", error: "Test address — not deliverable, kept in the inbox log only" };
    }
    if (cfg.resendApiKey) {
      const r = await postWithRetry("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: cfg.emailFrom, to: [input.to], subject: input.subject, text: input.text, html: html(input) }),
      });
      const j = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
      return r.ok ? { provider: "resend", ref: j.id, status: "sent" } : { provider: "resend", status: "failed", error: j.message ?? r.statusText };
    }
    if (cfg.brevoApiKey) {
      const m = cfg.emailFrom.match(/^(.*)<(.+)>$/);
      const r = await postWithRetry("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": cfg.brevoApiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          sender: m ? { name: m[1].trim(), email: m[2].trim() } : { email: cfg.emailFrom },
          to: [{ email: input.to }],
          subject: input.subject,
          textContent: input.text,
          htmlContent: html(input),
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { messageId?: string; message?: string };
      return r.ok ? { provider: "brevo", ref: j.messageId, status: "sent" } : { provider: "brevo", status: "failed", error: j.message ?? r.statusText };
    }
    return { provider: "log", status: "logged" };
  } catch (e) {
    return { provider: "error", status: "failed", error: e instanceof Error ? e.message : String(e) };
  }
}

/** Fire a notification. Never throws — notifications must not break order flow. */
export async function notify(input: NotifyInput) {
  // Respect the customer's email preference. The message is still written to
  // the notifications log, so it shows in their account inbox either way.
  let optedOut = false;
  if (input.userId && input.type !== "welcome") {
    const { data } = await adminClient().from("profiles").select("notify_email").eq("id", input.userId).maybeSingle();
    optedOut = data?.notify_email === false;
  }
  const result: Awaited<ReturnType<typeof sendViaProvider>> = optedOut
    ? { status: "logged", provider: "opt-out", error: "Customer has email notifications turned off" }
    : await sendViaProvider(input);
  try {
    await adminClient()
      .from("notifications")
      .insert({
        user_id: input.userId ?? null,
        order_id: input.orderId ?? null,
        to_email: input.to,
        subject: input.subject,
        body_text: input.text + (input.cta ? `\n\n${input.cta.label}: ${env.siteUrl}${input.cta.path}` : ""),
        type: input.type,
        status: result.status,
        provider: result.provider,
        provider_ref: result.ref ?? null,
        error: result.error ?? null,
      });
  } catch (e) {
    console.error("notification log failed", e);
  }
  return result;
}

/** Notify the production team (ADMIN_NOTIFY_EMAIL, or every admin profile). */
export async function notifyAdmins(input: Omit<NotifyInput, "to" | "userId">) {
  const cfg = serverEnv();
  let recipients: { id: string | null; email: string }[] = [];
  if (cfg.adminNotifyEmail) recipients = [{ id: null, email: cfg.adminNotifyEmail }];
  else {
    const { data } = await adminClient().from("profiles").select("id, email").eq("role", "admin");
    recipients = (data ?? []) as { id: string; email: string }[];
  }
  await Promise.all(recipients.map((r) => notify({ ...input, to: r.email, userId: r.id })));
}
