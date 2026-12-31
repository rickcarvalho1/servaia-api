import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/server";
import { persistPaymentRecordWithRetry } from "@/lib/payments";
import { handleSuccessfulCharge } from "@/lib/after-charge";
import { centsToDollars } from "@/lib/fees";
import { configuredWebhookSecrets, constructStripeEvent } from "@/lib/stripe-webhook";
import { connectStatusFromAccount, connectedAccountIdForUpdate } from "@/lib/stripe-connect";
import { planFromSubscriptionStatus } from "@/lib/pro";
import { applyVerifiedQuoteDeposit, retrieveVerifiedPaymentIntent } from "@/lib/quote-payments";
import { quoteStripeMetadataMatches } from "@/lib/quotes";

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

async function applyProSubscription(
  supabase: ReturnType<typeof createAdminClient>,
  subscription: Stripe.Subscription,
) {
  const companyId = subscription.metadata?.company_id;
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id;

  const status = subscription.status;
  const periodEnd = subscription.items?.data?.[0]?.current_period_end
    || (subscription as Stripe.Subscription & { current_period_end?: number }).current_period_end;
  const periodEndIso = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;

  const updates = {
    plan: planFromSubscriptionStatus(status, periodEndIso),
    subscription_status: status,
    stripe_subscription_id: subscription.id,
    stripe_customer_id: customerId || undefined,
    pro_current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    referral_trial: false,
  };

  if (companyId) {
    await supabase.from("service_companies").update(updates).eq("id", companyId);
    return;
  }
  if (customerId) {
    await supabase.from("service_companies").update(updates).eq("stripe_customer_id", customerId);
  }
}

async function saveSetupPaymentMethod(
  supabase: ReturnType<typeof createAdminClient>,
  setupIntent: Stripe.SetupIntent,
) {
  const customerId = setupIntent.metadata?.customer_id;
  const paymentMethodId =
    typeof setupIntent.payment_method === "string"
      ? setupIntent.payment_method
      : setupIntent.payment_method?.id;
  if (!customerId || !paymentMethodId) return;

  const stripe = getStripe();
  const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
  const isBank = paymentMethod.type === "us_bank_account";

  await supabase
    .from("customers")
    .update({
      stripe_payment_method: paymentMethodId,
      card_status: "active",
      payment_method: "card",
      payment_method_type: isBank ? "us_bank_account" : "card",
      card_brand: isBank ? paymentMethod.us_bank_account?.bank_name || "bank" : paymentMethod.card?.brand ?? null,
      card_last4: isBank ? paymentMethod.us_bank_account?.last4 ?? null : paymentMethod.card?.last4 ?? null,
      bank_last4: isBank ? paymentMethod.us_bank_account?.last4 ?? null : null,
      bank_name: isBank ? paymentMethod.us_bank_account?.bank_name ?? null : null,
      payment_method_status: "active",
    })
    .eq("id", customerId);
}

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  const secrets = configuredWebhookSecrets();

  if (!sig || secrets.length === 0) {
    console.error("Stripe webhook secret not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  let event: Stripe.Event;

  try {
    event = constructStripeEvent({
      stripe,
      payload: body,
      signature: sig,
      secrets,
    });
  } catch (err: any) {
    console.error("Webhook signature verification failed:", err.message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const supabase = await createAdminClient();

  switch (event.type) {
    case "payment_intent.processing": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await markPaymentByIntent(supabase, pi.id, "processing");
      break;
    }

    case "payment_intent.succeeded": {
      const pi = event.data.object as Stripe.PaymentIntent;
      if (pi.metadata?.kind === "quote_deposit" && pi.metadata?.quoteId) {
        const verified = await retrieveVerifiedPaymentIntent(pi.id);
        await applyVerifiedQuoteDeposit(supabase, verified, verified.metadata?.token || null);
        break;
      }

      const { data: existing } = await supabase
        .from("payments")
        .select("id, payment_status, business_id, customer_id, amount")
        .eq("stripe_charge_id", pi.id)
        .maybeSingle();

      if (existing) {
        if (existing.payment_status !== "refunded" && existing.payment_status !== "disputed") {
          await markPaymentByIntent(supabase, pi.id, "charged");
          if (existing.payment_status === "processing") {
            await handleSuccessfulCharge({
              businessId: existing.business_id,
              customerId: existing.customer_id,
              paymentId: existing.id,
              amountDollars: Number(existing.amount || 0).toFixed(2),
            });
          }
        }
        break;
      }

      const metadata = pi.metadata || {};
      if (metadata.platform === "servaia" && metadata.businessId && metadata.customerId) {
        const persisted = await persistPaymentRecordWithRetry({
          existingJobId: metadata.jobId || null,
          businessId: metadata.businessId,
          customerId: metadata.customerId,
          paymentIntentId: pi.id,
          chargeAmountCents: pi.amount,
          surchargeAmountCents: parseInt(metadata.surchargeAmountCents || "0", 10) || 0,
          crewMember: metadata.crewMember || null,
          paymentMethodType: metadata.paymentMethodType || null,
        });
        if (persisted.job) {
          await handleSuccessfulCharge({
            businessId: metadata.businessId,
            customerId: metadata.customerId,
            paymentId: persisted.job.id,
            amountDollars: centsToDollars(pi.amount),
          });
        }
      }
      break;
    }

    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      if (pi.metadata?.kind === "quote_deposit" && pi.metadata?.quoteId && pi.metadata?.token) {
        const verified = await retrieveVerifiedPaymentIntent(pi.id);
        const { data: quote } = await supabase
          .from("quotes")
          .select("id, customer_id, token")
          .eq("id", verified.metadata?.quoteId)
          .maybeSingle();
        if (
          quote?.token &&
          quoteStripeMetadataMatches({
            metadata: verified.metadata as Record<string, string>,
            quoteId: quote.id,
            token: quote.token,
            kind: "quote_deposit",
          })
        ) {
          await supabase
            .from("quotes")
            .update({ deposit_status: "failed" })
            .eq("id", quote.id)
            .neq("deposit_status", "paid");
        }
        break;
      }
      await markPaymentByIntent(supabase, pi.id, "failed");
      if (pi.metadata?.jobId) {
        await supabase
          .from("payments")
          .update({ payment_status: "failed", stripe_charge_id: pi.id })
          .eq("id", pi.metadata.jobId);
      }
      if (pi.metadata?.invoiceId) {
        await supabase.from("invoices").update({ status: "failed" }).eq("id", pi.metadata.invoiceId);
      }
      break;
    }

    case "setup_intent.succeeded": {
      const setupIntent = event.data.object as Stripe.SetupIntent;
      await saveSetupPaymentMethod(supabase, setupIntent);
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
        await supabase
          .from("quotes")
          .update({ deposit_status: "refunded" })
          .eq("deposit_payment_intent_id", paymentIntentId)
          .eq("deposit_status", "paid");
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
        if (event.type === "charge.dispute.created" && status === "disputed") {
          const { data: payment } = await supabase
            .from("payments")
            .select("id, business_id, amount, customers(full_name, name)")
            .eq("stripe_charge_id", paymentIntentId)
            .maybeSingle();
          if (payment) {
            const customer = Array.isArray(payment.customers) ? payment.customers[0] : payment.customers;
            const { notifyOwnerDispute } = await import("@/lib/receipts");
            await notifyOwnerDispute(
              payment.business_id,
              customer?.full_name || customer?.name || "Customer",
              Number(payment.amount || 0).toFixed(2),
              payment.id,
            );
          }
        }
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
      const accountId = connectedAccountIdForUpdate(account.id);
      if (!accountId) break;
      if (event.account && event.account !== accountId) break;

      await supabase
        .from("service_companies")
        .update({ stripe_connect_status: connectStatusFromAccount(account) })
        .eq("stripe_account_id", accountId);
      break;
    }

    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const companyId = session.metadata?.company_id;
      if (companyId && session.mode === "subscription") {
        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;
        const customerId =
          typeof session.customer === "string" ? session.customer : session.customer?.id;
        await supabase
          .from("service_companies")
          .update({
            plan: "pro",
            subscription_status: "active",
            stripe_subscription_id: subscriptionId || null,
            stripe_customer_id: customerId || undefined,
            referral_trial: false,
          })
          .eq("id", companyId);
      }
      break;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated": {
      await applyProSubscription(supabase, event.data.object as Stripe.Subscription);
      break;
    }

    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      await applyProSubscription(supabase, { ...subscription, status: "canceled" });
      break;
    }

    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionId =
        typeof (invoice as Stripe.Invoice & { subscription?: string | { id: string } }).subscription === "string"
          ? (invoice as Stripe.Invoice & { subscription?: string }).subscription
          : (invoice as Stripe.Invoice & { subscription?: { id: string } }).subscription?.id;
      if (subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        await applyProSubscription(supabase, subscription);
      }
      break;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId =
        typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
      if (customerId) {
        await supabase
          .from("service_companies")
          .update({ subscription_status: "past_due" })
          .eq("stripe_customer_id", customerId)
          .eq("plan", "pro");
      }
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
