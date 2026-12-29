"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from "@/lib/supabase/client";
import { calculateSurchargeCents, dollarsToCents } from "@/lib/fees";

type Job = {
  id: string;
  scheduled_for: string;
  notes: string | null;
  job_status: string;
  assigned_to: string | null;
  crew_member: string | null;
  customers: {
    id: string;
    full_name: string | null;
    name: string | null;
    phone: string | null;
    address: string | null;
    card_status: string | null;
    payment_method: string | null;
  };
  job_services: {
    name: string;
    price_charged: number;
  }[];
};

type Photo = { id: string; url: string; };
type PageView = "jobs" | "complete" | "charging" | "success";

function formatDateLocal(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function formatDateLabel(date: Date) {
  const today = formatDateLocal(new Date());
  const yesterday = formatDateLocal(addDays(new Date(), -1));
  const tomorrow = formatDateLocal(addDays(new Date(), 1));
  const key = formatDateLocal(date);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  if (key === tomorrow) return 'Tomorrow';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function CrewPage() {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [crewMember, setCrewMember] = useState("");
  const [businessId, setBusinessId] = useState("");
  const [surchargeEnabled, setSurchargeEnabled] = useState(false);
  const [surchargePercentage, setSurchargePercentage] = useState(3.5);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [view, setView] = useState<PageView>("jobs");

  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completeResult, setCompleteResult] = useState<any>(null);
  const [paymentNote, setPaymentNote] = useState('');
  const [countdown, setCountdown] = useState(3);

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadJobs = useCallback(async (date: Date) => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: member } = await supabase
      .from("team_members")
      .select("full_name, service_companies(id, surcharge_enabled, surcharge_percentage)")
      .eq("user_id", user.id)
      .single();

    if (!member) return;

    const company = member.service_companies as any;
    const bizId = company.id;
    setBusinessId(bizId);
    setSurchargeEnabled(!!company.surcharge_enabled);
    setSurchargePercentage(parseFloat(company.surcharge_percentage) || 3.5);
    setCrewMember(member.full_name || "");

    const dateStr = formatDateLocal(date);
    const { data } = await supabase
      .from("payments")
      .select(`
        id, scheduled_for, notes, job_status, assigned_to, crew_member,
        customers (id, full_name, name, phone, address, card_status, payment_method),
        job_services (name, price_charged)
      `)
      .eq("business_id", bizId)
      .eq("job_status", "scheduled")
      .gte("scheduled_for", `${dateStr}T00:00:00`)
      .lte("scheduled_for", `${dateStr}T23:59:59`)
      .order("scheduled_for", { ascending: true });

    setJobs((data ?? []) as any as Job[]);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadJobs(selectedDate);
  }, [selectedDate, loadJobs]);

  useEffect(() => {
    const jobId = searchParams.get('job');
    if (jobId && jobs.length > 0) {
      const job = jobs.find(j => j.id === jobId);
      if (job) {
        setSelectedJob(job);
        setView("complete");
        setCompleteError(null);
      }
    }
  }, [searchParams, jobs]);

  useEffect(() => {
    if (view === "success") {
      setCountdown(3);
      countdownRef.current = setInterval(() => {
        setCountdown(prev => {
          if (prev <= 1) {
            clearInterval(countdownRef.current!);
            resetToJobs();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => { if (countdownRef.current) clearInterval(countdownRef.current); };
  }, [view]);

  function resetToJobs() {
    setView("jobs");
    setSelectedJob(null);
    setPhotos([]);
    setCompleteResult(null);
    setPaymentNote('');
    loadJobs(selectedDate);
    router.push('/crew');
  }

  function changeDate(days: number) {
    setSelectedDate(prev => addDays(prev, days));
    setView("jobs");
    setSelectedJob(null);
    router.push('/crew');
  }

  async function handlePhotoCapture(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedJob) return;
    setUploadingPhoto(true);
    try {
      let lat: number | null = null, lng: number | null = null;
      try {
        const pos = await new Promise<GeolocationPosition | null>(resolve =>
          navigator.geolocation.getCurrentPosition(p => resolve(p), () => resolve(null), { timeout: 5000 })
        );
        if (pos) { lat = pos.coords.latitude; lng = pos.coords.longitude; }
      } catch {}

      const fd = new FormData();
      fd.append("file", file);
      fd.append("jobId", selectedJob.id);
      fd.append("businessId", businessId);
      fd.append("crewMember", crewMember);
      if (lat !== null) fd.append("lat", lat.toString());
      if (lng !== null) fd.append("lng", lng.toString());

      const res = await fetch("/api/photos/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.url) setPhotos(prev => [...prev, { id: data.photoId, url: data.url }]);
    } catch (err) {
      console.error("Photo upload error:", err);
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleCompleteJob() {
    if (!selectedJob) return;
    setCompleting(true);
    setCompleteError(null);
    setView("charging");

    try {
      const res = await fetch("/api/jobs/complete-scheduled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: selectedJob.id, crewMember, paymentNote }),
      });
      const data = await res.json();
      if (!res.ok) {
        setView("complete");
        setCompleteError(data.error || "Failed to complete job");
        setCompleting(false);
        return;
      }
      setCompleteResult(data);
      setView("success");
    } catch (err: any) {
      setView("complete");
      setCompleteError(err.message);
      setCompleting(false);
    }
  }

  function formatTime(iso: string) {
    return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  }

  function getCustomerName(job: Job) {
    return job.customers?.full_name || job.customers?.name || "Customer";
  }

  function getJobTotal(job: Job) {
    return job.job_services?.reduce((s, sv) => s + sv.price_charged, 0) || 0;
  }

  function getChargeTotal(job: Job) {
    const jobTotal = getJobTotal(job);
    const manual = job.customers?.payment_method === "cash_check" || job.customers?.payment_method === "invoice";
    const surcharge = calculateSurchargeCents(
      dollarsToCents(jobTotal),
      surchargeEnabled && !manual,
      surchargePercentage,
    ) / 100;
    return { jobTotal, surcharge, total: jobTotal + surcharge };
  }

  const isManualPayment = selectedJob?.customers?.payment_method === 'cash_check' || selectedJob?.customers?.payment_method === 'invoice';
  const cardActive = selectedJob?.customers?.card_status === "active" || selectedJob?.customers?.card_status === "authorized";
  const canComplete = isManualPayment || cardActive;

  // ── CHARGING VIEW ──────────────────────────────────────────────────────────
  if (view === "charging") {
    const total = selectedJob ? getChargeTotal(selectedJob).total : 0;
    return (
      <div className="min-h-screen bg-[#0A0C10] flex flex-col items-center justify-center p-6">
        <style>{`
          @keyframes spin-ring { to { transform: rotate(360deg); } }
          @keyframes pulse-text { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
          @keyframes fade-up { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
          .spin-ring { animation: spin-ring 1s linear infinite; }
          .pulse-text { animation: pulse-text 1.4s ease-in-out infinite; }
          .fade-up { animation: fade-up 0.5s ease forwards; }
        `}</style>
        <div className="relative w-32 h-32 mb-10">
          <svg className="spin-ring absolute inset-0" viewBox="0 0 128 128" fill="none">
            <circle cx="64" cy="64" r="56" stroke="rgba(201,168,76,0.15)" strokeWidth="6"/>
            <path d="M64 8 A56 56 0 0 1 120 64" stroke="#C9A84C" strokeWidth="6" strokeLinecap="round"/>
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <svg className="w-10 h-10" viewBox="0 0 24 24" fill="none">
              <path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" stroke="#C9A84C" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        </div>
        <p className="pulse-text text-xs font-bold tracking-[0.25em] uppercase text-[#C9A84C] mb-4">
          {isManualPayment ? "Completing job..." : "Charging card..."}
        </p>
        <p className="fade-up text-5xl font-bold font-mono text-white mb-2">${total.toFixed(2)}</p>
        {selectedJob && (
          <p className="text-[#7A8499] text-sm">{getCustomerName(selectedJob)}</p>
        )}
      </div>
    );
  }

  // ── SUCCESS VIEW ──────────────────────────────────────────────────────────
  if (view === "success" && completeResult) {
    const isManual = completeResult.manual;
    return (
      <div className="min-h-screen bg-[#0A0C10] flex flex-col items-center justify-center p-6">
        <style>{`
          @keyframes check-scale { 0% { transform:scale(0.4); opacity:0; } 60% { transform:scale(1.1); } 100% { transform:scale(1); opacity:1; } }
          @keyframes check-draw { from { stroke-dashoffset:80; } to { stroke-dashoffset:0; } }
          @keyframes slide-up { from { opacity:0; transform:translateY(24px); } to { opacity:1; transform:translateY(0); } }
          @keyframes shrink-bar { from { width:100%; } to { width:0%; } }
          .check-anim { animation: check-scale 0.5s cubic-bezier(0.175,0.885,0.32,1.275) forwards; }
          .check-path { stroke-dasharray:80; animation: check-draw 0.4s 0.4s ease forwards; stroke-dashoffset:80; }
          .slide-up-1 { animation: slide-up 0.4s 0.6s ease forwards; opacity:0; }
          .slide-up-2 { animation: slide-up 0.4s 0.75s ease forwards; opacity:0; }
          .slide-up-3 { animation: slide-up 0.4s 0.9s ease forwards; opacity:0; }
          .slide-up-4 { animation: slide-up 0.4s 1.05s ease forwards; opacity:0; }
          .countdown-bar { animation: shrink-bar 3s linear forwards; }
        `}</style>

        <div className="check-anim w-28 h-28 mb-8">
          <svg viewBox="0 0 112 112" fill="none">
            <circle cx="56" cy="56" r="52" fill={isManual ? "rgba(201,168,76,0.12)" : "rgba(61,191,127,0.12)"} stroke={isManual ? "#C9A84C" : "#3DBF7F"} strokeWidth="2"/>
            <path className="check-path" d="M32 56 L48 72 L80 40" stroke={isManual ? "#C9A84C" : "#3DBF7F"} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>

        <p className="slide-up-1 text-xs font-bold tracking-[0.2em] uppercase mb-2" style={{ color: isManual ? '#C9A84C' : '#3DBF7F' }}>
          {isManual ? "Job complete" : "✓ Paid"}
        </p>

        <p className="slide-up-2 font-mono text-white mb-1" style={{ fontSize: 'clamp(2.5rem,12vw,4rem)', fontWeight: 800, lineHeight: 1 }}>
          ${completeResult.amount}
        </p>

        <p className="slide-up-3 text-[#7A8499] text-base mb-2">
          {isManual ? "Collect payment manually" : `Charged to ${selectedJob ? getCustomerName(selectedJob) : 'customer'}`}
        </p>

        {!isManual && (
          <div className="slide-up-4 flex items-center gap-2 mb-8">
            <div className="w-2 h-2 rounded-full bg-[#3DBF7F]" />
            <p className="text-[#3DBF7F] text-sm font-semibold">Payment sent to owner</p>
          </div>
        )}

        {photos.length > 0 && (
          <p className="slide-up-4 text-xs text-[#7A8499] mb-8">
            {photos.length} photo{photos.length !== 1 ? "s" : ""} uploaded
          </p>
        )}

        <button onClick={() => { if (countdownRef.current) clearInterval(countdownRef.current); resetToJobs(); }}
          className="w-full max-w-xs py-4 rounded-2xl border border-[rgba(255,255,255,0.1)] text-[#7A8499] text-sm font-semibold mb-6">
          Back to jobs
        </button>

        <div className="w-full max-w-xs h-0.5 bg-[rgba(255,255,255,0.07)] rounded overflow-hidden">
          <div className="countdown-bar h-full rounded" style={{ background: isManual ? '#C9A84C' : '#3DBF7F' }} />
        </div>
        <p className="text-[#4A5268] text-xs mt-2">Returning in {countdown}s…</p>
      </div>
    );
  }

  // ── COMPLETE VIEW ─────────────────────────────────────────────────────────
  if (view === "complete" && selectedJob) {
    const { surcharge, total } = getChargeTotal(selectedJob);
    return (
      <div className="min-h-screen bg-[#0A0C10]">
        {/* Header */}
        <div className="bg-[#0F1219] border-b border-[rgba(255,255,255,0.07)] px-4 py-4 flex items-center gap-3">
          <button
            onClick={() => { setView("jobs"); setPhotos([]); setCompleteError(null); setPaymentNote(''); router.push('/crew'); }}
            className="p-2.5 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] transition">
            <svg className="h-5 w-5 text-[#7A8499]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex-1">
            <p className="font-bold text-white text-lg leading-tight">{getCustomerName(selectedJob)}</p>
            <p className="text-xs text-[#7A8499]">{formatTime(selectedJob.scheduled_for)}</p>
          </div>
          <div className="text-right">
            <p className="text-xl font-bold font-mono text-[#C9A84C]">${total.toFixed(2)}</p>
          </div>
        </div>

        <div className="p-4 space-y-3 max-w-lg mx-auto pb-8">

          {/* Address */}
          {selectedJob.customers?.address && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.07)]">
              <svg className="h-4 w-4 text-[#C9A84C] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <p className="text-[#C0C8DC] text-sm">{selectedJob.customers.address}</p>
            </div>
          )}

          {/* Services */}
          <div className="bg-[#0F1219] rounded-2xl border border-[rgba(255,255,255,0.07)] p-5">
            <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#4A5268] mb-4">Services</p>
            <div className="space-y-2.5">
              {selectedJob.job_services.map((s, i) => (
                <div key={i} className="flex justify-between items-center">
                  <span className="text-[#C0C8DC] text-sm">{s.name}</span>
                  <span className="font-mono font-bold text-white text-sm">${s.price_charged.toFixed(2)}</span>
                </div>
              ))}
              {surcharge > 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-[#C0C8DC] text-sm">Card surcharge</span>
                  <span className="font-mono font-bold text-white text-sm">${surcharge.toFixed(2)}</span>
                </div>
              )}
              <div className="pt-2.5 mt-2.5 border-t border-[rgba(255,255,255,0.07)] flex justify-between items-center">
                <span className="font-bold text-white text-sm">Total</span>
                <span className="font-mono font-bold text-[#C9A84C] text-xl">${total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Photos */}
          <div className="bg-[#0F1219] rounded-2xl border border-[rgba(255,255,255,0.07)] p-5">
            <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#4A5268] mb-4">
              Photos {photos.length > 0 && <span className="text-[#C9A84C]">({photos.length})</span>}
            </p>
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-3">
                {photos.map(p => (
                  <img key={p.id} src={p.url} alt="Job photo" className="w-full aspect-square object-cover rounded-xl" />
                ))}
              </div>
            )}
            <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoCapture} />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingPhoto}
              className="w-full py-3.5 border-2 border-dashed border-[rgba(255,255,255,0.1)] rounded-xl text-sm text-[#4A5268] hover:border-[#C9A84C] hover:text-[#C9A84C] transition-colors flex items-center justify-center gap-2 disabled:opacity-40 min-h-[52px]">
              {uploadingPhoto ? (
                <><svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>Uploading…</>
              ) : (
                <><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>Add photo</>
              )}
            </button>
          </div>

          {/* Manual payment note */}
          {isManualPayment && (
            <div className="bg-[#0F1219] rounded-2xl border border-[rgba(201,168,76,0.2)] p-5 space-y-3">
              <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#C9A84C]">Manual Payment</p>
              <p className="text-sm text-[#7A8499]">
                {selectedJob.customers?.payment_method === 'cash_check' ? 'Collect cash or check on-site.' : 'Customer is invoiced separately.'} No card will be charged.
              </p>
              <input
                type="text"
                placeholder="Payment note: Check #1234, Cash, Zelle… (optional)"
                value={paymentNote}
                onChange={e => setPaymentNote(e.target.value)}
                className="w-full px-4 py-3 bg-[rgba(255,255,255,0.04)] border border-[rgba(255,255,255,0.1)] rounded-xl text-sm text-white placeholder-[#4A5268] outline-none focus:border-[#C9A84C] transition-colors"
              />
            </div>
          )}

          {!isManualPayment && !cardActive && (
            <div className="rounded-2xl bg-[rgba(224,82,82,0.08)] border border-[rgba(224,82,82,0.2)] px-4 py-4 text-sm text-[#E05252]">
              ⚠️ No card on file — ask owner to send authorization link to this customer.
            </div>
          )}

          {completeError && (
            <div className="rounded-2xl bg-[rgba(224,82,82,0.08)] border border-[rgba(224,82,82,0.2)] px-4 py-4 text-sm text-[#E05252]">
              {completeError}
            </div>
          )}

          {/* THE BIG BUTTON */}
          <button
            onClick={handleCompleteJob}
            disabled={completing || !canComplete}
            className={`w-full py-5 font-black text-lg rounded-2xl transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed tracking-wide min-h-[64px] shadow-lg ${
              isManualPayment
                ? 'bg-[#C9A84C] text-[#0A0C10] shadow-[0_8px_32px_rgba(201,168,76,0.3)]'
                : 'bg-[#C9A84C] text-[#0A0C10] shadow-[0_8px_32px_rgba(201,168,76,0.3)]'
            }`}>
            {isManualPayment ? `Mark Job Done →` : `Charge $${total.toFixed(2)} →`}
          </button>

          <p className="text-xs text-[#4A5268] text-center">
            {isManualPayment ? 'Job will be marked complete. Collect payment from customer.' : 'Card on file will be charged immediately.'}
          </p>
        </div>
      </div>
    );
  }

  // ── JOBS LIST VIEW ─────────────────────────────────────────────────────────
  const isToday = formatDateLocal(selectedDate) === formatDateLocal(new Date());

  return (
    <div className="min-h-screen bg-[#0A0C10]">
      {/* Header */}
      <div className="bg-[#0F1219] border-b border-[rgba(255,255,255,0.07)] px-4 pt-5 pb-4">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h1 className="text-xl font-bold text-white leading-tight">My Jobs</h1>
              {crewMember && <p className="text-sm text-[#7A8499] mt-0.5">{crewMember}</p>}
            </div>
            <div className="text-right">
              {!loading && (
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                  jobs.length > 0 ? 'bg-[rgba(201,168,76,0.12)] text-[#C9A84C]' : 'bg-[rgba(255,255,255,0.06)] text-[#4A5268]'
                }`}>
                  {jobs.length} job{jobs.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>

          {/* Date navigator */}
          <div className="flex items-center gap-3">
            <button onClick={() => changeDate(-1)}
              className="p-2.5 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] transition border border-[rgba(255,255,255,0.07)]">
              <svg className="h-4 w-4 text-[#7A8499]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div className="flex-1 text-center">
              <p className="font-bold text-white text-base">{formatDateLabel(selectedDate)}</p>
              <p className="text-xs text-[#7A8499]">
                {selectedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </p>
            </div>
            <button onClick={() => changeDate(1)}
              className="p-2.5 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] transition border border-[rgba(255,255,255,0.07)]">
              <svg className="h-4 w-4 text-[#7A8499]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 max-w-lg mx-auto space-y-3">
        {loading ? (
          /* Skeleton */
          <div className="space-y-3 mt-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-[#0F1219] rounded-2xl border border-[rgba(255,255,255,0.07)] p-5 animate-pulse">
                <div className="flex items-start justify-between mb-3">
                  <div className="space-y-2">
                    <div className="h-4 w-32 bg-[rgba(255,255,255,0.06)] rounded-full" />
                    <div className="h-3 w-24 bg-[rgba(255,255,255,0.04)] rounded-full" />
                  </div>
                  <div className="h-6 w-16 bg-[rgba(255,255,255,0.06)] rounded-full" />
                </div>
                <div className="flex gap-2">
                  <div className="h-6 w-20 bg-[rgba(255,255,255,0.04)] rounded-full" />
                  <div className="h-6 w-16 bg-[rgba(255,255,255,0.04)] rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-20 h-20 rounded-full bg-[rgba(255,255,255,0.04)] flex items-center justify-center mx-auto mb-5">
              <svg className="h-9 w-9 text-[#2A2F3A]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </div>
            <p className="font-bold text-white text-lg mb-2">
              {isToday ? "No jobs today" : `No jobs ${formatDateLabel(selectedDate).toLowerCase()}`}
            </p>
            <p className="text-sm text-[#4A5268]">Use the arrows to navigate dates</p>
          </div>
        ) : (
          <>
            {isToday && jobs.length > 0 && (
              <p className="text-xs font-bold tracking-[0.15em] uppercase text-[#4A5268] px-1 pt-1">
                {jobs.length} job{jobs.length !== 1 ? "s" : ""} scheduled
              </p>
            )}
            {jobs.map((job, index) => {
              const name = getCustomerName(job);
              const total = getJobTotal(job);
              const hasCard = job.customers?.card_status === "active" || job.customers?.card_status === "authorized";
              const isManual = job.customers?.payment_method === 'cash_check' || job.customers?.payment_method === 'invoice';

              return (
                <button
                  key={job.id}
                  onClick={() => router.push(`/crew?job=${job.id}`)}
                  className="w-full bg-[#0F1219] rounded-2xl border border-[rgba(255,255,255,0.07)] p-5 text-left hover:border-[rgba(201,168,76,0.3)] hover:bg-[#111520] transition-all active:scale-[0.99] shadow-sm"
                  style={{ animationDelay: `${index * 50}ms` }}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0 pr-3">
                      <p className="font-bold text-white text-lg leading-tight truncate">{name}</p>
                      {job.customers?.address && (
                        <p className="text-xs text-[#7A8499] mt-1 flex items-center gap-1">
                          <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                          <span className="truncate">{job.customers.address}</span>
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-2xl font-black font-mono text-[#C9A84C]">${total.toFixed(2)}</p>
                      <p className="text-xs text-[#4A5268] mt-0.5">{formatTime(job.scheduled_for)}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {job.job_services.map((s, i) => (
                      <span key={i} className="px-2.5 py-1 rounded-full text-xs bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.08)] text-[#7A8499]">
                        {s.name}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-[rgba(255,255,255,0.06)]">
                    {isManual ? (
                      <span className="text-xs text-[#C9A84C] font-semibold flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#C9A84C]" />
                        {job.customers?.payment_method === 'cash_check' ? 'Cash/Check' : 'Manual'}
                      </span>
                    ) : hasCard ? (
                      <span className="text-xs text-[#3DBF7F] font-semibold flex items-center gap-1.5">
                        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                        Card on file
                      </span>
                    ) : (
                      <span className="text-xs text-[#E8A020] font-semibold">⚠️ No card</span>
                    )}
                    <span className="text-xs text-[#C9A84C] font-bold">Tap to complete →</span>
                  </div>
                </button>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
