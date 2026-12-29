import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/server";
import { persistPaymentRecordWithRetry } from "@/lib/payments";

function getStripe() {
  return new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: "2026-04-22.dahlia",
  });
}

async function markPaymentByIntent(
  supabase: ReturnType<typeof createAdminClient>,
  paymentIntentId: string,
  status: string,
) {
  await supabase
    .from("payments")
    .update({ payment_status: status })
    .eq("stripe_charge_id", paymentIntentId);
}

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig || !webhookSecret || webhookSecret === "whsec_placeholder") {
    console.error("Stripe webhook secret not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err: any) {
    console.error("Webhook signature verification failed:", err.message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const supabase = await createAdminClient();

  switch (event.type) {
    case "payment_intent.succeeded": {
      const pi = event.data.object as Stripe.PaymentIntent;
      const { data: existing } = await supabase
        .from("payments")
        .select("id, payment_status")
        .eq("stripe_charge_id", pi.id)
        .maybeSingle();

      if (existing) {
        if (existing.payment_status !== "refunded" && existing.payment_status !== "disputed") {
          await markPaymentByIntent(supabase, pi.id, "charged");
        }
        break;
      }

      const metadata = pi.metadata || {};
      if (metadata.platform === "servaia" && metadata.businessId && metadata.customerId) {
        await persistPaymentRecordWithRetry({
          existingJobId: metadata.jobId || null,
          businessId: metadata.businessId,
          customerId: metadata.customerId,
          paymentIntentId: pi.id,
          chargeAmountCents: pi.amount,
          surchargeAmountCents: parseInt(metadata.surchargeAmountCents || "0", 10) || 0,
          crewMember: metadata.crewMember || null,
        });
      }
      break;
    }

    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await markPaymentByIntent(supabase, pi.id, "failed");
      if (pi.metadata?.jobId) {
        await supabase
          .from("payments")
          .update({ payment_status: "failed", stripe_charge_id: pi.id })
          .eq("id", pi.metadata.jobId);
      }
      break;
    }

    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const paymentIntentId =
        typeof charge.payment_intent === "string"
          ? charge.payment_intent
          : charge.payment_intent?.id;
      if (paymentIntentId) {
        await markPaymentByIntent(supabase, paymentIntentId, "refunded");
      }
      break;
    }

    case "charge.dispute.created":
    case "charge.dispute.updated": {
      const dispute = event.data.object as Stripe.Dispute;
      const paymentIntentId =
        typeof dispute.payment_intent === "string"
          ? dispute.payment_intent
          : dispute.payment_intent?.id;
      if (paymentIntentId) {
        const status = dispute.status === "won" ? "charged" : "disputed";
        await markPaymentByIntent(supabase, paymentIntentId, status);
      }
      break;
    }

    case "charge.dispute.closed": {
      const dispute = event.data.object as Stripe.Dispute;
      const paymentIntentId =
        typeof dispute.payment_intent === "string"
          ? dispute.payment_intent
          : dispute.payment_intent?.id;
      if (paymentIntentId) {
        const status = dispute.status === "won" ? "charged" : "disputed";
        await markPaymentByIntent(supabase, paymentIntentId, status);
      }
      break;
    }

    case "account.updated": {
      const account = event.data.object as Stripe.Account;
      const status =
        account.charges_enabled && account.payouts_enabled
          ? "active"
          : account.requirements?.disabled_reason ||
              (account.requirements?.currently_due?.length ?? 0) > 0
            ? "restricted"
            : "pending";
      await supabase
        .from("service_companies")
        .update({ stripe_connect_status: status })
        .eq("stripe_account_id", account.id);
      break;
    }

    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const companyId = session.metadata?.company_id;

      if (companyId && session.mode === "subscription") {
        await supabase
          .from("service_companies")
          .update({
            subscription_status: "active",
          })
          .eq("id", companyId);
      }
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
