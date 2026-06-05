"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { CardElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { ArrowLeft, CheckCircle2, AlertCircle, Send, CreditCard, Edit2, ChevronRight } from "lucide-react";

type Customer = {
  id: string;
  full_name: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  card_status: string | null;
  card_brand: string | null;
  card_last4: string | null;
  stripe_customer_id: string | null;
  stripe_payment_method: string | null;
  created_at: string;
};

type Job = {
  id: string;
  created_at: string;
  completed_at?: string;
  amount: number;
  notes: string | null;
  payment_status?: string;
  job_services: { name: string; price_charged: number }[];
};

type Service = {
  id: string;
  name: string;
  default_price: number;
  emoji: string | null;
};

type PriceOverride = {
  id: string;
  service_id: string;
  price: number;
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}

export default function CustomerDetailPage() {
  const params = useParams();
  const customerId = params.id as string;

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [overrides, setOverrides] = useState<PriceOverride[]>([]);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ full_name: "", email: "", phone: "", address: "" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [sendingLink, setSendingLink] = useState(false);
  const [linkMessage, setLinkMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [savingPrices, setSavingPrices] = useState(false);
  const [pricesDirty, setPricesDirty] = useState(false);
  const [localPrices, setLocalPrices] = useState<Record<string, string>>({});

  const [showBulkChange, setShowBulkChange] = useState(false);
  const [bulkType, setBulkType] = useState<'percent' | 'amount'>('percent');
  const [bulkValue, setBulkValue] = useState('');

  const [showManualCardModal, setShowManualCardModal] = useState(false);

  const supabase = createClient();

  const loadCustomer = useCallback(async () => {
    const { data } = await supabase.from("customers").select("*").eq("id", customerId).single();
    if (data) {
      setCustomer(data);
      setEditForm({ full_name: data.full_name || data.name || "", email: data.email || "", phone: data.phone || "", address: data.address || "" });
    }
  }, [customerId, supabase]);

  const loadJobs = useCallback(async () => {
    const { data } = await supabase.from("payments")
      .select(`id, created_at, completed_at, amount, notes, payment_status, job_services(name, price_charged)`)
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false });
    setJobs(data ?? []);
  }, [customerId, supabase]);

  const loadServicesAndOverrides = useCallback(async () => {
    const { data: customerData } = await supabase.from("customers").select("business_id").eq("id", customerId).single();
    if (!customerData?.business_id) return;
    const [{ data: svcs }, { data: ovr }] = await Promise.all([
      supabase.from("services").select("id, name, default_price, emoji").eq("business_id", customerData.business_id).eq("active", true).order("sort_order"),
      supabase.from("customer_services").select("id, service_id, price").eq("customer_id", customerId),
    ]);
    const svcList = svcs ?? [];
    const ovrList = ovr ?? [];
    setServices(svcList);
    setOverrides(ovrList);
    const map: Record<string, string> = {};
    svcList.forEach(svc => {
      const override = ovrList.find(o => o.service_id === svc.id);
      map[svc.id] = override ? override.price.toString() : svc.default_price.toString();
    });
    setLocalPrices(map);
  }, [customerId, supabase]);

  useEffect(() => {
    async function init() {
      setLoading(true);
      await Promise.all([loadCustomer(), loadJobs(), loadServicesAndOverrides()]);
      setLoading(false);
    }
    init();
  }, [loadCustomer, loadJobs, loadServicesAndOverrides]);

  async function handleSaveEdit() {
    setSaving(true); setSaveError(null);
    const { error } = await supabase.from("customers").update({ full_name: editForm.full_name, email: editForm.email || null, phone: editForm.phone || null, address: editForm.address || null }).eq("id", customerId);
    if (error) { setSaveError("Failed to save changes."); setSaving(false); return; }
    await loadCustomer();
    setEditing(false); setSaving(false);
  }

  async function handleSendAuthLink() {
    setSendingLink(true); setLinkMessage(null);
    try {
      const res = await fetch("/api/auth/send-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerId }) });
      const data = await res.json();
      if (!res.ok) setLinkMessage({ type: "error", text: data.error ?? "Failed to send link." });
      else setLinkMessage({ type: "success", text: data.authLink ? `Test link: ${data.authLink}` : "✓ Auth link sent via SMS!" });
    } catch { setLinkMessage({ type: "error", text: "Network error. Please try again." }); }
    finally { setSendingLink(false); }
  }

  function handlePriceChange(serviceId: string, value: string) {
    setLocalPrices(prev => ({ ...prev, [serviceId]: value }));
    setPricesDirty(true);
  }

  function handleBulkChange() {
    const val = parseFloat(bulkValue);
    if (isNaN(val)) return;
    const updated: Record<string, string> = {};
    Object.entries(localPrices).forEach(([serviceId, price]) => {
      const current = parseFloat(price) || 0;
      const newPrice = bulkType === 'percent' ? current * (1 + val / 100) : current + val;
      updated[serviceId] = Math.max(0, newPrice).toFixed(2);
    });
    setLocalPrices(updated);
    setPricesDirty(true);
    setShowBulkChange(false);
    setBulkValue('');
  }

  async function handleSavePrices() {
    setSavingPrices(true);
    await supabase.from("customer_services").delete().eq("customer_id", customerId);
    const toInsert = Object.entries(localPrices)
      .filter(([, val]) => val !== "" && !isNaN(parseFloat(val)))
      .map(([serviceId, val]) => ({ customer_id: customerId, service_id: serviceId, price: parseFloat(val) }));
    if (toInsert.length > 0) await supabase.from("customer_services").insert(toInsert);
    await loadServicesAndOverrides();
    setPricesDirty(false); setSavingPrices(false);
  }

  if (loading) return (
    <div className="flex h-64 items-center justify-center">
      <div className="w-8 h-8 border-2 border-[#DDE1EC] border-t-[#C9A84C] rounded-full animate-spin" />
    </div>
  );

  if (!customer) return (
    <div className="p-6 text-center text-gray-500">
      Customer not found. <Link href="/dashboard/customers" className="text-[#0E1117] underline">Back to customers</Link>
    </div>
  );

  const displayName = customer.full_name || customer.name || "Unknown";
  const initials = displayName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const cardActive = customer.card_status === "active" || customer.card_status === "authorized";
  const cardPending = customer.card_status === "pending";
  const totalSpend = jobs.filter(j => j.payment_status === 'charged' || j.payment_status === 'succeeded').reduce((sum, j) => sum + (j.amount ?? 0), 0);
  const jobCount = jobs.length;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <Link href="/dashboard/customers" className="inline-flex items-center gap-1.5 text-sm text-[#6B7490] hover:text-[#0E1117] transition">
        <ArrowLeft size={15} /> All Customers
      </Link>

      {/* ── HERO CARD ── */}
      <div className="rounded-2xl bg-[#0E1117] text-white p-6">
        {editing ? (
          <div className="space-y-4">
            <h2 className="font-semibold text-white">Edit customer</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[['full_name', 'Full name', 'text', 'Sarah Johnson'], ['email', 'Email', 'email', 'sarah@email.com'], ['phone', 'Phone', 'tel', '(555) 000-0000'], ['address', 'Address', 'text', '123 Main St']].map(([field, label, type, placeholder]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-[#7A8499] mb-1.5">{label}</label>
                  <input type={type} value={(editForm as any)[field]} onChange={e => setEditForm(p => ({ ...p, [field]: e.target.value }))} placeholder={placeholder}
                    className="w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.06)] px-3 py-2.5 text-sm text-white placeholder-[#4A5268] outline-none focus:border-[#C9A84C]" />
                </div>
              ))}
            </div>
            {saveError && <p className="text-sm text-[#E05252]">{saveError}</p>}
            <div className="flex gap-2 pt-1">
              <button onClick={handleSaveEdit} disabled={saving} className="rounded-xl bg-[#C9A84C] px-5 py-2.5 text-sm font-bold text-[#0A0C10] hover:bg-[#E8C96A] disabled:opacity-50 transition">
                {saving ? "Saving…" : "Save changes"}
              </button>
              <button onClick={() => { setEditing(false); setSaveError(null); }} className="rounded-xl border border-[rgba(255,255,255,0.1)] px-4 py-2.5 text-sm font-medium text-[#7A8499] hover:bg-[rgba(255,255,255,0.05)] transition">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[rgba(201,168,76,0.15)] border border-[rgba(201,168,76,0.2)] flex items-center justify-center text-xl font-black text-[#C9A84C] shrink-0">
                {initials}
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white leading-tight">{displayName}</h1>
                <div className="mt-1 space-y-0.5 text-sm text-[#7A8499]">
                  {customer.email && <p>{customer.email}</p>}
                  {customer.phone && <p>{customer.phone}</p>}
                  {customer.address && <p>{customer.address}</p>}
                </div>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2 shrink-0">
              <div className="text-right">
                <p className="text-3xl font-black font-mono text-[#C9A84C]">${totalSpend.toFixed(2)}</p>
                <p className="text-xs text-[#4A5268] mt-0.5">{jobCount} job{jobCount !== 1 ? "s" : ""} total</p>
              </div>
              <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(255,255,255,0.1)] px-3 py-1.5 text-xs font-medium text-[#7A8499] hover:bg-[rgba(255,255,255,0.06)] transition">
                <Edit2 size={12} /> Edit
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── CARD STATUS BANNER ── */}
      <div className={`rounded-2xl p-5 border ${
        cardActive ? 'bg-[rgba(61,191,127,0.05)] border-[rgba(61,191,127,0.2)]' :
        cardPending ? 'bg-[rgba(232,160,32,0.05)] border-[rgba(232,160,32,0.2)]' :
        'bg-[rgba(224,82,82,0.05)] border-[rgba(224,82,82,0.2)]'
      }`}>
        <div className="flex items-start gap-4">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
            cardActive ? 'bg-[rgba(61,191,127,0.12)]' : cardPending ? 'bg-[rgba(232,160,32,0.12)]' : 'bg-[rgba(224,82,82,0.12)]'
          }`}>
            <CreditCard size={20} style={{ color: cardActive ? '#3DBF7F' : cardPending ? '#E8A020' : '#E05252' }} />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <p className="font-bold text-[#0E1117]">
                {cardActive ? (customer.card_brand
                  ? `${customer.card_brand.charAt(0).toUpperCase()}${customer.card_brand.slice(1)} ···· ${customer.card_last4}`
                  : "Card on file")
                : cardPending ? "Authorization pending"
                : "No card on file"}
              </p>
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                cardActive ? 'bg-[rgba(61,191,127,0.12)] text-[#3DBF7F]' :
                cardPending ? 'bg-[rgba(232,160,32,0.12)] text-[#E8A020]' :
                'bg-[rgba(224,82,82,0.12)] text-[#E05252]'
              }`}>
                {cardActive ? '✓ Active' : cardPending ? 'Pending' : 'Not saved'}
              </span>
            </div>
            <p className="text-sm text-[#6B7490] mb-4">
              {cardActive ? "Card charges automatically when crew marks a job done."
              : cardPending ? "Awaiting customer to authorize their card via the link."
              : "Send an authorization link so this customer can save their card."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button onClick={handleSendAuthLink} disabled={sendingLink || !customer.phone}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  cardActive
                    ? 'bg-white border border-[#DDE1EC] text-[#0E1117] hover:bg-[#F8F9FC]'
                    : 'bg-[#0E1117] text-white hover:bg-[#1a2130]'
                }`}>
                <Send size={14} />
                {sendingLink ? "Sending…" : cardActive ? "Re-send auth link" : "Send auth link →"}
              </button>
              <button onClick={() => setShowManualCardModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#DDE1EC] bg-white text-sm font-medium text-[#0E1117] hover:bg-[#F8F9FC] transition">
                <CreditCard size={14} /> Enter card manually
              </button>
            </div>
            {!customer.phone && <p className="text-xs text-[#6B7490] mt-2">Add a phone number to send an auth link.</p>}
            {linkMessage && (
              <div className={`mt-3 rounded-xl px-4 py-3 text-sm break-all ${linkMessage.type === "success" ? "bg-[rgba(61,191,127,0.08)] text-[#3DBF7F] border border-[rgba(61,191,127,0.2)]" : "bg-[rgba(224,82,82,0.08)] text-[#E05252] border border-[rgba(224,82,82,0.2)]"}`}>
                {linkMessage.text}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── PRICING ── */}
      {services.length > 0 && (
        <div className="rounded-2xl border border-[#DDE1EC] bg-white shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-[#0E1117]">Service Pricing</h2>
              <p className="text-xs text-[#6B7490] mt-0.5">Custom rates for this customer. Applies to future jobs only.</p>
            </div>
            <button onClick={() => setShowBulkChange(!showBulkChange)}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#DDE1EC] text-[#6B7490] hover:bg-[#F8F9FC] hover:text-[#0E1117] transition">
              Adjust All
            </button>
          </div>

          {showBulkChange && (
            <div className="bg-[#F8F9FC] rounded-xl border border-[#DDE1EC] p-4 space-y-3">
              <p className="text-sm font-semibold text-[#0E1117]">Change all prices by:</p>
              <div className="flex items-center gap-3">
                <div className="flex rounded-lg border border-[#DDE1EC] overflow-hidden">
                  <button onClick={() => setBulkType('percent')} className={`px-3 py-1.5 text-xs font-bold transition ${bulkType === 'percent' ? 'bg-[#0E1117] text-white' : 'bg-white text-[#6B7490] hover:bg-[#F8F9FC]'}`}>%</button>
                  <button onClick={() => setBulkType('amount')} className={`px-3 py-1.5 text-xs font-bold transition ${bulkType === 'amount' ? 'bg-[#0E1117] text-white' : 'bg-white text-[#6B7490] hover:bg-[#F8F9FC]'}`}>$</button>
                </div>
                <input type="number" step="0.01" placeholder={bulkType === 'percent' ? '10 or -10' : '5 or -5'} value={bulkValue} onChange={e => setBulkValue(e.target.value)}
                  className="w-28 rounded-lg border border-[#DDE1EC] px-3 py-1.5 text-sm text-[#0E1117] outline-none focus:border-[#0E1117]" />
                <span className="text-xs text-[#6B7490]">{bulkType === 'percent' ? 'percent' : 'dollars'}</span>
              </div>
              <p className="text-xs text-[#6B7490]">Use negative to decrease (e.g., -10)</p>
              <div className="flex gap-2">
                <button onClick={handleBulkChange} className="px-4 py-2 bg-[#0E1117] text-white text-xs font-bold rounded-lg hover:bg-[#1a2130] transition">Apply</button>
                <button onClick={() => { setShowBulkChange(false); setBulkValue(''); }} className="px-4 py-2 border border-[#DDE1EC] text-[#6B7490] text-xs font-medium rounded-lg hover:bg-[#F8F9FC] transition">Cancel</button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {services.map(svc => (
              <div key={svc.id} className="flex items-center gap-3 rounded-xl border border-[#DDE1EC] px-4 py-3.5">
                <span className="text-lg w-7 text-center">{svc.emoji ?? "🔧"}</span>
                <span className="flex-1 text-sm font-medium text-[#0E1117]">{svc.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#6B7490] text-sm">$</span>
                  <input type="number" value={localPrices[svc.id] ?? svc.default_price.toString()} onChange={e => handlePriceChange(svc.id, e.target.value)}
                    className="w-24 rounded-lg border border-[#DDE1EC] px-2 py-1.5 text-sm text-right font-mono outline-none focus:border-[#0E1117] bg-white" />
                </div>
              </div>
            ))}
          </div>

          {pricesDirty && (
            <button onClick={handleSavePrices} disabled={savingPrices}
              className="rounded-xl bg-[#0E1117] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1a2130] disabled:opacity-50 transition">
              {savingPrices ? "Saving…" : "Save pricing"}
            </button>
          )}
        </div>
      )}

      {/* ── JOB HISTORY TIMELINE ── */}
      <div className="rounded-2xl border border-[#DDE1EC] bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DDE1EC]">
          <h2 className="font-semibold text-[#0E1117]">Payment History</h2>
          {jobCount > 0 && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F8F9FC] border border-[#DDE1EC] text-[#6B7490]">
              {jobCount} job{jobCount !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        {jobs.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#F8F9FC] border border-[#DDE1EC] flex items-center justify-center mx-auto mb-4">
              <CreditCard size={24} className="text-[#DDE1EC]" />
            </div>
            <p className="font-semibold text-[#0E1117] mb-1">No jobs yet</p>
            <p className="text-sm text-[#6B7490]">Jobs completed for this customer will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#DDE1EC]">
            {jobs.map((job, i) => {
              const date = job.completed_at || job.created_at;
              const paid = job.payment_status === 'charged' || job.payment_status === 'succeeded';
              const manual = job.payment_status === 'manual_collection';
              const failed = job.payment_status === 'failed';

              return (
                <div key={job.id} className="flex items-start gap-4 px-6 py-4 hover:bg-[#F8F9FC] transition-colors">
                  {/* timeline dot */}
                  <div className="flex flex-col items-center pt-0.5 shrink-0">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                      paid ? 'bg-[rgba(61,191,127,0.1)]' :
                      manual ? 'bg-[rgba(201,168,76,0.1)]' :
                      failed ? 'bg-[rgba(224,82,82,0.1)]' :
                      'bg-[#F8F9FC]'
                    }`}>
                      {paid && <CheckCircle2 size={14} style={{ color: '#3DBF7F' }} />}
                      {manual && <span className="text-xs font-bold text-[#C9A84C]">$</span>}
                      {failed && <AlertCircle size={14} style={{ color: '#E05252' }} />}
                      {!paid && !manual && !failed && <div className="w-2 h-2 rounded-full bg-[#DDE1EC]" />}
                    </div>
                    {i < jobs.length - 1 && <div className="w-px flex-1 bg-[#DDE1EC] mt-1 min-h-[20px]" />}
                  </div>

                  <div className="flex-1 min-w-0 pb-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#0E1117] truncate">
                          {job.job_services?.map(s => s.name).join(", ") || "Service"}
                        </p>
                        <p className="text-xs text-[#6B7490] mt-0.5">{timeAgo(date)}</p>
                        {job.notes && <p className="text-xs text-[#6B7490] mt-1 truncate">{job.notes}</p>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold font-mono text-[#0E1117]">${job.amount.toFixed(2)}</p>
                        <p className={`text-xs font-semibold mt-0.5 ${paid ? 'text-[#3DBF7F]' : manual ? 'text-[#C9A84C]' : failed ? 'text-[#E05252]' : 'text-[#6B7490]'}`}>
                          {paid ? 'Charged' : manual ? 'Manual' : failed ? 'Failed' : 'Pending'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showManualCardModal && (
        <ManualCardModal
          customerId={customerId}
          onClose={() => setShowManualCardModal(false)}
          onSuccess={() => { loadCustomer(); setTimeout(() => setShowManualCardModal(false), 1500); }}
        />
      )}
    </div>
  );
}

function ManualCardModal({ customerId, onClose, onSuccess }: { customerId: string; onClose: () => void; onSuccess: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true); setError(null);
    try {
      const res = await fetch("/api/stripe/setup-intent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerId }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const { error: confirmError, setupIntent } = await stripe.confirmSetup({ elements, clientSecret: data.clientSecret, redirect: "if_required" });
      if (confirmError) { setError(confirmError.message ?? "Something went wrong."); setSubmitting(false); return; }
      if (setupIntent?.status === "succeeded") {
        const updateRes = await fetch("/api/customers/update-card", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerId, setupIntentId: setupIntent.id }) });
        const updateData = await updateRes.json();
        if (!updateRes.ok) throw new Error(updateData.error);
        setSuccess(true);
        onSuccess();
      } else {
        setError("Card setup did not complete. Please try again.");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center p-4 z-50 backdrop-blur-sm">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl">
        {success ? (
          <div className="text-center py-6">
            <div className="w-16 h-16 rounded-full bg-[rgba(61,191,127,0.1)] border-2 border-[#3DBF7F] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 size={28} style={{ color: '#3DBF7F' }} />
            </div>
            <p className="font-bold text-[#0E1117] text-lg mb-1">✓ Card saved!</p>
            <p className="text-sm text-[#6B7490]">This customer will be charged automatically.</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-[#0E1117]">Enter Card Details</h3>
              <button onClick={onClose} className="p-2 rounded-lg text-[#6B7490] hover:bg-[#F8F9FC] transition">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Card Information</label>
                <div className="border border-[#DDE1EC] rounded-xl p-4 bg-[#F8F9FC]">
                  <CardElement options={{ style: { base: { fontSize: '16px', color: '#0E1117', '::placeholder': { color: '#9BA3B8' } } } }} />
                </div>
              </div>
              {error && <div className="rounded-xl bg-[rgba(224,82,82,0.08)] border border-[rgba(224,82,82,0.2)] px-4 py-3 text-sm text-[#E05252]">{error}</div>}
              <div className="flex gap-3">
                <button type="button" onClick={onClose} className="flex-1 py-3.5 border border-[#DDE1EC] text-[#6B7490] font-semibold rounded-xl hover:bg-[#F8F9FC] transition">Cancel</button>
                <button type="submit" disabled={submitting || !stripe} className="flex-1 py-3.5 bg-[#0E1117] text-white font-bold rounded-xl hover:bg-[#1a2130] disabled:opacity-50 transition">
                  {submitting ? "Saving…" : "Save Card"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
