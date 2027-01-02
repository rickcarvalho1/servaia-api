// v2
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import Stripe from "stripe";

export async function POST(req: NextRequest) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: "2026-04-22.dahlia",
  });
  try {
    const { token, setupIntentId, smsOptIn, smsPhone, standingTipPercent, standingTipCents, tipCents } = await req.json();

    if (!token || !setupIntentId) {
      return NextResponse.json(
        { error: "token and setupIntentId are required" },
        { status: 400 }
      );
    }

    const supabase = await createAdminClient();

    const { data: authToken, error: tokenError } = await supabase
      .from("auth_tokens")
      .select("customer_id, expires_at, used")
      .eq("token", token)
      .maybeSingle();

    let customerId = authToken?.customer_id as string | undefined
    let jobPay = false
    if (!customerId) {
      const { loadJobPayToken } = await import("@/lib/job-pay")
      const loaded = await loadJobPayToken(token)
      if (!loaded.ok) {
        return NextResponse.json({ error: "Invalid or expired link" }, { status: 401 })
      }
      customerId = loaded.row.customer_id
      jobPay = true
    } else if (tokenError || !authToken) {
      return NextResponse.json(
        { error: "Invalid or expired link" },
        { status: 401 }
      );
    }

    if (authToken?.used) {
      return NextResponse.json(
        { error: "This link has already been used" },
        { status: 401 }
      );
    }

    if (authToken && new Date(authToken.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "This link has expired. Please request a new one." },
        { status: 401 }
      );
    }

    const setupIntent = await stripe.setupIntents.retrieve(setupIntentId, {
      expand: ["payment_method"],
    });

    if (setupIntent.status !== "succeeded" && setupIntent.status !== "requires_action") {
      return NextResponse.json(
        { error: "Payment method setup did not complete successfully" },
        { status: 400 }
      );
    }

    if (
      setupIntent.metadata?.token &&
      setupIntent.metadata.token !== token
    ) {
      return NextResponse.json(
        { error: "Card setup does not match this link" },
        { status: 403 }
      );
    }

    if (
      setupIntent.metadata?.customer_id &&
      setupIntent.metadata.customer_id !== customerId
    ) {
      return NextResponse.json(
        { error: "Card setup does not match this customer" },
        { status: 403 }
      );
    }

    const paymentMethodId =
      typeof setupIntent.payment_method === "string"
        ? setupIntent.payment_method
        : setupIntent.payment_method?.id;

    if (!paymentMethodId) {
      return NextResponse.json(
        { error: "No payment method found on SetupIntent" },
        { status: 400 }
      );
    }

    const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
    const isBank = paymentMethod.type === "us_bank_account";
    const pendingVerification = setupIntent.status === "requires_action";
    const cardBrand = isBank
      ? paymentMethod.us_bank_account?.bank_name || "bank"
      : paymentMethod.card?.brand ?? null;
    const cardLast4 = isBank
      ? paymentMethod.us_bank_account?.last4 ?? null
      : paymentMethod.card?.last4 ?? null;

    const { error: updateError } = await supabase
      .from("customers")
      .update({
        stripe_payment_method: paymentMethodId,
        card_status: pendingVerification ? "pending" : "active",
        card_brand: cardBrand,
        card_last4: cardLast4,
        payment_method: "card",
        payment_method_type: isBank ? "us_bank_account" : "card",
        bank_last4: isBank ? cardLast4 : null,
        bank_name: isBank ? cardBrand : null,
        payment_method_status: pendingVerification ? "pending_verification" : "active",
        standing_tip_percent: (() => {
          const percent = Number(standingTipPercent || 0)
          return percent > 0 && percent <= 100 ? percent : null
        })(),
        standing_tip_cents: (() => {
          const cents = Math.round(Number(standingTipCents) || 0)
          return cents > 0 && cents <= 50_000 ? cents : null
        })(),
      })
      .eq("id", customerId);

    if (updateError) {
      console.error("Customer update error:", updateError);
      return NextResponse.json(
        { error: "Failed to save payment method" },
        { status: 500 }
      );
    }

    if (smsOptIn) {
      const { data: customer } = await supabase.from('customers').select('business_id, service_companies(name, company_name)').eq('id', customerId).maybeSingle()
      const company = Array.isArray(customer?.service_companies) ? customer?.service_companies[0] : customer?.service_companies
      const { recordSmsOptIn } = await import('@/lib/sms-opt-in-server')
      await recordSmsOptIn({
        customerId: customerId!,
        source: jobPay ? 'pay' : 'authorize',
        smsOptIn: true,
        phone: smsPhone,
        businessName: company?.company_name || company?.name || 'your service business',
      })
    }

    if (!pendingVerification) {
      if (jobPay) {
        const pendingTip = Math.round(Number(tipCents) || 0)
        if (pendingTip < 0 || pendingTip > 50_000) {
          return NextResponse.json({ error: 'Enter a valid tip amount.' }, { status: 400 })
        }
        const { loadJobPayToken } = await import("@/lib/job-pay")
        const loaded = await loadJobPayToken(token)
        if (loaded.ok && pendingTip > 0) {
          await supabase.from('payments').update({ pending_tip_cents: pendingTip }).eq('id', loaded.row.job_id)
        }
        await supabase.from("job_pay_tokens").update({ used_at: new Date().toISOString() }).eq("token", token)
      } else {
        await supabase
          .from("auth_tokens")
          .update({ used: true })
          .eq("token", token);
      }
    }

    return NextResponse.json({
      success: true,
      pendingVerification,
      message: pendingVerification
        ? "Bank account saved. Check your email to verify microdeposits."
        : "Payment method saved successfully",
      card: cardBrand && cardLast4 ? `${cardBrand} ending in ${cardLast4}` : null,
    });
  } catch (err) {
    console.error("confirm error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}