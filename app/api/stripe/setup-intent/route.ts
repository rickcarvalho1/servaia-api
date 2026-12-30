import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireCustomerAccess } from "@/lib/auth";
import { getStripe } from "@/lib/payments";
import { getCompanyPlan } from "@/lib/company";
import { isProActive } from "@/lib/pro";

function setupIntentParams(customerId: string, allowAch: boolean, extra: Record<string, string> = {}) {
  return {
    customer: customerId,
    payment_method_types: allowAch ? ["card", "us_bank_account"] : ["card"],
    usage: "off_session" as const,
    payment_method_options: allowAch
      ? {
          us_bank_account: {
            verification_method: "automatic" as const,
            financial_connections: { permissions: ["payment_method" as const] },
          },
        }
      : undefined,
    metadata: extra,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = await createAdminClient();
    const { localPreviewEnabled } = await import('@/lib/local-preview')
    if (localPreviewEnabled() && body.token) {
      const { data: authToken } = await supabase
        .from('auth_tokens')
        .select('customer_id, expires_at, used')
        .eq('token', body.token)
        .maybeSingle()
      if (!authToken) return NextResponse.json({ error: 'invalid' }, { status: 401 })
      const { data: customer } = await supabase
        .from('customers')
        .select('id, full_name, name, phone, business_id, service_companies(id, name, company_name, cancellation_fee_enabled, cancellation_fee_type, cancellation_fee_amount, cancellation_notice_hours)')
        .eq('id', authToken.customer_id)
        .maybeSingle()
      const company = Array.isArray(customer?.service_companies) ? customer?.service_companies[0] : customer?.service_companies
      return NextResponse.json({
        preview: true,
        clientSecret: 'preview',
        customerName: customer?.full_name || customer?.name || '',
        businessName: company?.company_name || company?.name || 'Your service provider',
        hasPhone: Boolean(customer?.phone),
        policyLine: (await import('@/lib/cancellation')).cancellationPolicyLine(company?.company_name || company?.name || 'Your service provider', company || {}),
      })
    }

    const stripe = getStripe();

    if (body.payToken) {
      const { loadJobPayToken } = await import('@/lib/job-pay')
      const loaded = await loadJobPayToken(body.payToken)
      if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: 401 })
      body.token = null
      body.customerId = loaded.row.customer_id
      const { data: customer } = await supabase
        .from('customers')
        .select('id, full_name, name, email, stripe_customer_id, business_id')
        .eq('id', loaded.row.customer_id)
        .single()
      if (!customer) return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
      let stripeCustomerId = customer.stripe_customer_id
      if (!stripeCustomerId && process.env.STRIPE_SECRET_KEY) {
        const stripeCustomer = await stripe.customers.create({
          name: customer.full_name || customer.name || '',
          email: customer.email ?? undefined,
          metadata: { supabase_customer_id: customer.id },
        })
        stripeCustomerId = stripeCustomer.id
        await supabase.from('customers').update({ stripe_customer_id: stripeCustomerId }).eq('id', customer.id)
      }
      if (!stripeCustomerId) {
        return NextResponse.json({ error: 'Card form is not available in local preview.' }, { status: 400 })
      }
      const setupIntent = await stripe.setupIntents.create(
        setupIntentParams(stripeCustomerId, false, { customer_id: customer.id, pay_token: body.payToken, job_id: loaded.row.job_id }),
      )
      return NextResponse.json({ clientSecret: setupIntent.client_secret, customerName: customer.full_name || customer.name || '' })
    }

    if (body.token) {
      const { data: authToken, error: tokenError } = await supabase
        .from("auth_tokens")
        .select("customer_id, expires_at, used")
        .eq("token", body.token)
        .single();

      if (tokenError || !authToken) {
        return NextResponse.json({ error: "invalid" }, { status: 401 });
      }

      if (authToken.used) {
        return NextResponse.json({ error: "used" }, { status: 401 });
      }

      if (new Date(authToken.expires_at) < new Date()) {
        return NextResponse.json({ error: "expired" }, { status: 401 });
      }

      const { data: customer } = await supabase
        .from("customers")
        .select(`
          id,
          full_name,
          name,
          email,
          phone,
          stripe_customer_id,
          business_id,
          service_companies (
            id,
            name,
            plan,
            subscription_status,
            pro_current_period_end,
            cancellation_fee_enabled,
            cancellation_fee_type,
            cancellation_fee_amount,
            cancellation_notice_hours
          )
        `)
        .eq("id", authToken.customer_id)
        .single();

      if (!customer) {
        return NextResponse.json(
          { error: "Customer not found" },
          { status: 404 }
        );
      }

      const customerName = customer.full_name || customer.name || "";
      let stripeCustomerId = customer.stripe_customer_id;

      if (!stripeCustomerId) {
        const stripeCustomer = await stripe.customers.create({
          name: customerName,
          email: customer.email ?? undefined,
          metadata: { supabase_customer_id: customer.id },
        });
        stripeCustomerId = stripeCustomer.id;
        await supabase
          .from("customers")
          .update({ stripe_customer_id: stripeCustomerId })
          .eq("id", customer.id);
      }

      const company = Array.isArray(customer.service_companies)
        ? customer.service_companies[0]
        : customer.service_companies;
      const allowAch = isProActive(company);

      const setupIntent = await stripe.setupIntents.create(
        setupIntentParams(stripeCustomerId, allowAch, {
          customer_id: customer.id,
          token: body.token,
        }),
      );

      return NextResponse.json({
        clientSecret: setupIntent.client_secret,
        customerName,
        businessName: company?.name ?? "Your service provider",
        hasPhone: Boolean(customer.phone),
        allowAch,
        policyLine: (await import("@/lib/cancellation")).cancellationPolicyLine(company?.name ?? "Your service provider", company || {}),
      });
    }

    if (body.customerId) {
      const access = await requireCustomerAccess(body.customerId);
      if (!access.ok) return access.response;

      const { data: customer } = await supabase
        .from("customers")
        .select("id, full_name, name, email, stripe_customer_id")
        .eq("id", body.customerId)
        .single();

      if (!customer) {
        return NextResponse.json(
          { error: "Customer not found" },
          { status: 404 }
        );
      }

      let stripeCustomerId = customer.stripe_customer_id;
      const customerName = customer.full_name || customer.name || "";

      if (!stripeCustomerId) {
        const stripeCustomer = await stripe.customers.create({
          name: customerName,
          email: customer.email ?? undefined,
          metadata: { supabase_customer_id: customer.id },
        });
        stripeCustomerId = stripeCustomer.id;
        await supabase
          .from("customers")
          .update({ stripe_customer_id: stripeCustomerId })
          .eq("id", customer.id);
      }

      const company = await getCompanyPlan(access.membership.businessId);
      const allowAch = isProActive(company);

      const setupIntent = await stripe.setupIntents.create(
        setupIntentParams(stripeCustomerId, allowAch, { customer_id: customer.id }),
      );

      return NextResponse.json({ clientSecret: setupIntent.client_secret, allowAch });
    }

    return NextResponse.json(
      { error: "token or customerId is required" },
      { status: 400 }
    );
  } catch (err) {
    console.error("setup-intent error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
