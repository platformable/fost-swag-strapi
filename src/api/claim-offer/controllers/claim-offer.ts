/**
 * claim-offer controller
 *
 * `create` is overridden so that:
 *  - the offer is loaded from the database by its documentId (the client only
 *    has to send `email` and `offer_documentID`; any other fields it sends are
 *    ignored, so recipients and offer details can't be spoofed)
 *  - after the claim is saved it sends an email to the claimer, an email to
 *    the offer owner (`offer.contact_email`) and a Discord alert
 *    (`DISCORD_WEBHOOK_URL`), followed by a second Discord alert saying
 *    whether the emails were sent
 */

import { factories } from "@strapi/strapi"
import { errors } from "@strapi/utils"
import {
  buildClaimerEmail,
  buildOwnerEmail,
  type ClaimEmailOffer,
} from "../../../utils/claim-emails"
import {
  sendClaimDiscordAlert,
  sendClaimEmailStatusAlert,
  type ClaimEmailStatus,
} from "../../../utils/discord"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function settledStatus(
  results: PromiseSettledResult<unknown>[],
  jobs: { label: string }[],
  label: string,
): Pick<ClaimEmailStatus, "status" | "error"> {
  const i = jobs.findIndex((j) => j.label === label)
  const r = results[i]
  if (!r) return { status: "skipped" }
  if (r.status === "fulfilled") return { status: "sent" }
  return {
    status: "failed",
    error: String((r.reason as Error)?.message ?? r.reason).slice(0, 300),
  }
}

export default factories.createCoreController(
  "api::claim-offer.claim-offer",
  ({ strapi }) => ({
    async create(ctx) {
      const data = (ctx.request.body as { data?: Record<string, unknown> })
        ?.data
      if (!data || typeof data !== "object") {
        throw new errors.ValidationError(
          'Missing "data" payload in the request body',
        )
      }

      const email = String(data.email ?? "")
        .trim()
        .toLowerCase()
      const offerDocumentId = String(data.offer_documentID ?? "").trim()

      if (!EMAIL_RE.test(email)) {
        throw new errors.ValidationError("Invalid email address")
      }
      if (!offerDocumentId) {
        throw new errors.ValidationError("Missing offer_documentID")
      }

      const offer = (await strapi.documents("api::offer.offer").findOne({
        documentId: offerDocumentId,
        status: "published",
        populate: ["sponsor", "offer_type"],
      })) as unknown as ClaimEmailOffer | null

      if (!offer || offer.is_active === false) {
        throw new errors.NotFoundError("Offer not found or no longer active")
      }

      const claim = await strapi
        .documents("api::claim-offer.claim-offer")
        .create({
          data: {
            email,
            offer_documentID: offerDocumentId,
            offer_title: offer.offer_title ?? "",
            offer_type: offer.offer_type?.offer_name ?? "",
            sponsor_name: offer.sponsor?.sponsor_name ?? "",
            offer_value:
              offer.offer_value != null ? String(offer.offer_value) : "",
            contact_email: offer.contact_email ?? "",
            offer: offerDocumentId,
          },
        })

      // Notifications never fail the claim: it is already saved. Failures are logged.
      const emailService = strapi.plugin("email").service("email")
      const ownerEmail = offer.contact_email?.trim() ?? ""
      const jobs: { label: string; send: Promise<unknown> }[] = [
        {
          label: "claimer email",
          send: emailService.send({ to: email, ...buildClaimerEmail(offer) }),
        },
      ]
      if (process.env.DISCORD_WEBHOOK_URL?.trim()) {
        jobs.push({
          label: "Discord alert",
          send: sendClaimDiscordAlert(offer, email),
        })
      } else {
        strapi.log.warn(
          "[claim-offer] DISCORD_WEBHOOK_URL is not set; Discord alert skipped",
        )
      }
      if (EMAIL_RE.test(ownerEmail)) {
        jobs.push({
          label: "owner email",
          send: emailService.send({
            to: ownerEmail,
            replyTo: email,
            ...buildOwnerEmail(offer, email),
          }),
        })
      } else {
        strapi.log.warn(
          `[claim-offer] Offer ${offerDocumentId} has no valid contact_email; owner email skipped`,
        )
      }

      const results = await Promise.allSettled(jobs.map((j) => j.send))

      // Second Discord alert: did the emails go out?
      const emailStatuses: ClaimEmailStatus[] = [
        {
          label: "Claimer email",
          recipient: email,
          ...settledStatus(results, jobs, "claimer email"),
        },
        EMAIL_RE.test(ownerEmail)
          ? {
              label: "Owner email",
              recipient: ownerEmail,
              ...settledStatus(results, jobs, "owner email"),
            }
          : {
              label: "Owner email",
              recipient: ownerEmail,
              status: "skipped",
              error: "Offer has no valid contact_email",
            },
      ]
      try {
        await sendClaimEmailStatusAlert(offer, email, emailStatuses)
      } catch (e) {
        strapi.log.error(
          `[claim-offer] Failed to send email status Discord alert for claim ${claim.documentId}: ${
            (e as Error)?.message ?? e
          }`,
        )
      }

      results.forEach((r, i) => {
        if (r.status === "rejected") {
          strapi.log.error(
            `[claim-offer] Failed to send ${jobs[i].label} for claim ${claim.documentId}: ${
              (r.reason as Error)?.message ?? r.reason
            }`,
          )
        } else {
          strapi.log.info(
            `[claim-offer] Sent ${jobs[i].label} for claim ${claim.documentId}`,
          )
        }
      })

      // sanitizeOutput / transformResponse are provided by the core controller
      const sanitized = await this.sanitizeOutput!(claim, ctx)
      ctx.status = 201
      return this.transformResponse!(sanitized)
    },
  }),
)
