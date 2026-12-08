/**
 * Discord webhook notification for a claimed offer.
 * Ported from swag-server (src/notifications/notifications.ts).
 * Needs DISCORD_WEBHOOK_URL; when it is missing the alert is skipped.
 */

import type { ClaimEmailOffer } from "./claim-emails"

const GREEN = 3066993
const RED = 15158332

// Discord rejects empty field values and values over 1024 characters
const field = (name: string, value: unknown, inline = false) => {
  const v = String(value ?? "").trim()
  return { name, value: (v || "—").slice(0, 1024), inline }
}

/**
 * Sends the alert. Resolves to false when no webhook is configured,
 * throws when Discord rejects the request.
 */
export async function sendClaimDiscordAlert(
  offer: ClaimEmailOffer,
  claimerEmail: string,
): Promise<boolean> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim()
  if (!webhookUrl) return false

  const body = {
    embeds: [
      {
        title: `🎉 New Offer Claimed: ${offer.offer_title ?? "Untitled offer"}`.slice(0, 256),
        color: GREEN,
        fields: [
          field("Offer", offer.offer_title),
          field("Sponsor", offer.sponsor?.sponsor_name, true),
          field("Offer type", offer.offer_type?.offer_name, true),
          field("Claimed by", claimerEmail),
          field("Owner contact", offer.contact_email),
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }

  await postToDiscord(webhookUrl, body)
  return true
}

async function postToDiscord(webhookUrl: string, body: unknown) {
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`Discord responded ${res.status}: ${text.slice(0, 200)}`)
  }
}

export type ClaimEmailStatus = {
  label: string
  recipient: string
  status: "sent" | "failed" | "skipped"
  error?: string
}

/**
 * Second alert: reports whether the claim emails were sent.
 * Green when none failed, red when at least one failed.
 * "sent" means the SMTP server accepted the message, not that it was delivered.
 */
export async function sendClaimEmailStatusAlert(
  offer: ClaimEmailOffer,
  claimerEmail: string,
  statuses: ClaimEmailStatus[],
): Promise<boolean> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim()
  if (!webhookUrl) return false

  const failed = statuses.some((s) => s.status === "failed")
  const icon = { sent: "✅", failed: "❌", skipped: "⚠️" }
  const title = failed
    ? "❌ Claim emails NOT sent"
    : "✅ Claim emails sent"

  const body = {
    embeds: [
      {
        title: `${title}: ${offer.offer_title ?? "Untitled offer"}`.slice(0, 256),
        color: failed ? RED : GREEN,
        fields: [
          field("Claimed by", claimerEmail),
          ...statuses.map((s) =>
            field(
              s.label,
              `${icon[s.status]} ${s.status} — ${s.recipient || "no recipient"}${
                s.error ? `\n${s.error}` : ""
              }`,
            ),
          ),
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }

  await postToDiscord(webhookUrl, body)
  return true
}
