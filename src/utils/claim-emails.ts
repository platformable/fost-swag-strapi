/**
 * Email templates for a claimed offer.
 * All offer values are HTML-escaped before being inserted.
 */

export type ClaimEmailOffer = {
  documentId: string
  offer_title?: string | null
  offer_value?: number | string | null
  is_active?: boolean | null
  what_you_get?: string | null
  redeem_step_01?: string | null
  redeem_step_02?: string | null
  redeem_step_03?: string | null
  redeem_step_04?: string | null
  coupon_coude?: string | null
  discount_amount?: string | null
  price_after_discount?: string | null
  redemption_method?: string | null
  expires_days?: number | null
  terms?: string | null
  landing_url?: string | null
  useful_link_1?: string | null
  useful_link_2?: string | null
  course_link?: string | null
  contact_email?: string | null
  sponsor?: { sponsor_name?: string | null; sponsor_url?: string | null } | null
  offer_type?: { offer_name?: string | null } | null
}

type EmailContent = { subject: string; text: string; html: string }

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

const nl2br = (v: unknown) => esc(v).replace(/\r?\n/g, "<br>")

const isHttpUrl = (v?: string | null): v is string =>
  !!v && /^https?:\/\//i.test(v.trim())

const wrap = (title: string, body: string) => `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:28px;border-top:4px solid #FC6200">
    <h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
    ${body}
  </div>
</body></html>`

const section = (heading: string, html: string) =>
  `<h2 style="font-size:15px;margin:20px 0 8px">${esc(heading)}</h2>${html}`

export function buildClaimerEmail(offer: ClaimEmailOffer): EmailContent {
  const title = offer.offer_title ?? "your offer"
  const sponsor = offer.sponsor?.sponsor_name ?? ""
  const steps = [
    offer.redeem_step_01,
    offer.redeem_step_02,
    offer.redeem_step_03,
    offer.redeem_step_04,
  ].filter((s): s is string => !!s && s.trim() !== "")
  const links = [
    offer.landing_url,
    offer.course_link,
    offer.useful_link_1,
    offer.useful_link_2,
  ].filter(isHttpUrl)

  let html = `<p>Thanks for claiming <strong>${esc(title)}</strong>${
    sponsor ? ` from <strong>${esc(sponsor)}</strong>` : ""
  }. Here are the details.</p>`
  const text: string[] = [
    `Thanks for claiming ${title}${sponsor ? ` from ${sponsor}` : ""}.`,
    "",
  ]

  if (offer.coupon_coude) {
    html += section(
      "Your code",
      `<p style="font-size:18px;font-weight:bold;letter-spacing:1px;background:#fff4ec;border:1px dashed #FC6200;padding:12px;text-align:center">${esc(
        offer.coupon_coude,
      )}</p>`,
    )
    text.push(`Your code: ${offer.coupon_coude}`, "")
  }
  if (offer.what_you_get) {
    html += section("What you get", `<p>${nl2br(offer.what_you_get)}</p>`)
    text.push("What you get:", offer.what_you_get, "")
  }
  if (offer.discount_amount || offer.price_after_discount) {
    const parts = [
      offer.discount_amount && `Discount: ${offer.discount_amount}`,
      offer.price_after_discount &&
        `Price after discount: ${offer.price_after_discount}`,
    ].filter(Boolean) as string[]
    html += section("Pricing", `<p>${parts.map(esc).join("<br>")}</p>`)
    text.push(...parts, "")
  }
  if (steps.length) {
    html += section(
      "How to redeem",
      `<ol style="padding-left:20px">${steps
        .map((s) => `<li style="margin-bottom:6px">${esc(s)}</li>`)
        .join("")}</ol>`,
    )
    text.push("How to redeem:", ...steps.map((s, i) => `${i + 1}. ${s}`), "")
  }
  if (links.length) {
    html += section(
      "Useful links",
      `<ul style="padding-left:20px">${links
        .map((l) => `<li><a href="${esc(l)}" style="color:#FC6200">${esc(l)}</a></li>`)
        .join("")}</ul>`,
    )
    text.push("Useful links:", ...links, "")
  }
  if (offer.expires_days) {
    html += `<p style="color:#6b7280">This offer expires ${esc(
      offer.expires_days,
    )} days after claiming.</p>`
    text.push(`This offer expires ${offer.expires_days} days after claiming.`, "")
  }
  if (offer.terms) {
    html += section(
      "Terms & conditions",
      `<p style="font-size:12px;color:#6b7280">${nl2br(offer.terms)}</p>`,
    )
    text.push("Terms & conditions:", offer.terms, "")
  }
  if (offer.contact_email) {
    html += `<p style="color:#6b7280">Questions about this offer? Contact ${esc(
      offer.contact_email,
    )}.</p>`
    text.push(`Questions about this offer? Contact ${offer.contact_email}.`)
  }

  return {
    subject: `Your offer: ${title}`,
    text: text.join("\n"),
    html: wrap(`You're all set!`, html),
  }
}

export function buildOwnerEmail(
  offer: ClaimEmailOffer,
  claimerEmail: string,
): EmailContent {
  const title = offer.offer_title ?? "your offer"
  const claimedAt = new Date().toUTCString()
  const rows: [string, string][] = [
    ["Claimed by", claimerEmail],
    ["Offer", title],
    ["Offer type", offer.offer_type?.offer_name ?? ""],
    ["Sponsor", offer.sponsor?.sponsor_name ?? ""],
    ["Offer value", offer.offer_value != null ? String(offer.offer_value) : ""],
    ["Claimed at", claimedAt],
  ].filter(([, v]) => v !== "") as [string, string][]

  const html =
    `<p>Someone just claimed one of your offers on FOST Digital Swag.</p>` +
    `<table style="border-collapse:collapse;width:100%;font-size:14px">${rows
      .map(
        ([k, v]) =>
          `<tr><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;color:#6b7280;width:35%">${esc(
            k,
          )}</td><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb">${esc(v)}</td></tr>`,
      )
      .join("")}</table>` +
    `<p style="color:#6b7280">Reply to this email to contact the claimer directly.</p>`

  return {
    subject: `New claim: ${title}`,
    text: [
      "Someone just claimed one of your offers on FOST Digital Swag.",
      "",
      ...rows.map(([k, v]) => `${k}: ${v}`),
      "",
      "Reply to this email to contact the claimer directly.",
    ].join("\n"),
    html: wrap("New offer claim", html),
  }
}
