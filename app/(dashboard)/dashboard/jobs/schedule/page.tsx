"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, Plus, Trash2, CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";

const CREW_COLORS = ['#4F8EF7', '#3DBF7F', 'var(--accent)', '#E05252', '#9B59B6', '#1ABC9C'];

function MiniCalendar({ selected, onChange }: { selected: Date | null; onChange: (d: Date) => void }) {
  const today = new Date();
  const [viewDate, setViewDate] = useState(selected || today);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthName = viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let i = 1; i <= daysInMonth; i++) cells.push(i);
  while (cells.length % 7 !== 0) cells.push(null);

  function isToday(day: number) {
    return day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
  }
  function isSelected(day: number) {
    return selected && day === selected.getDate() && month === selected.getMonth() && year === selected.getFullYear();
  }
  function isPast(day: number) {
    const d = new Date(year, month, day);
    d.setHours(0,0,0,0);
    const t = new Date(); t.setHours(0,0,0,0);
    return d < t;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => setViewDate(new Date(year, month - 1, 1))}
          className="p-2 rounded-lg hover:bg-[#F8F9FC] border border-[var(--line)] transition">
          <ChevronLeft size={16} className="text-[#6B7490]" />
        </button>
        <span className="font-semibold text-[var(--foreground)] text-sm">{monthName}</span>
        <button onClick={() => setViewDate(new Date(year, month + 1, 1))}
          className="p-2 rounded-lg hover:bg-[#F8F9FC] border border-[var(--line)] transition">
          <ChevronRight size={16} className="text-[#6B7490]" />
        </button>
      </div>

      <div className="grid grid-cols-7 mb-2">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
          <div key={d} className="text-center text-xs font-bold text-[#6B7490] py-1">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((day, i) => {
          if (!day) return <div key={i} />;
          const past = isPast(day);
          const sel = isSelected(day);
          const tod = isToday(day);
          return (
            <button
              key={i}
              disabled={past}
              onClick={() => { onChange(new Date(year, month, day)); }}
              className={`aspect-square flex items-center justify-center rounded-xl text-sm font-medium transition-all min-h-[40px] ${
                sel ? 'bg-[var(--foreground)] text-white font-bold shadow-sm' :
                tod ? 'bg-[rgba(201,168,76,0.12)] text-[var(--accent)] font-bold border border-[rgba(201,168,76,0.3)]' :
                past ? 'text-[var(--line)] cursor-not-allowed' :
                'text-[var(--foreground)] hover:bg-[#F8F9FC]'
              }`}>
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function ScheduleJobPage() {
  const router = useRouter();
  const supabase = createClient();

  const [customers, setCustomers] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedServices, setSelectedServices] = useState<any[]>([]);
  const [addons, setAddons] = useState<{ name: string; price: string }[]>([]);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [timeStr, setTimeStr] = useState("08:00");
  const [assignedTo, setAssignedTo] = useState("");
  const [notes, setNotes] = useState("");
  const [businessId, setBusinessId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<1|2|3>(1);
  const [customerPrices, setCustomerPrices] = useState<Record<string, number>>({});

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: member } = await supabase.from("team_members").select("full_name, service_companies(id)").eq("user_id", user.id).single();
      if (!member) return;
      const bizId = (member.service_companies as any).id;
      setBusinessId(bizId);
      const [{ data: custs }, { data: svcs }, { data: team }] = await Promise.all([
        supabase.from("customers").select("*").eq("business_id", bizId).order("full_name"),
        supabase.from("services").select("*").eq("business_id", bizId).eq("active", true).order("sort_order"),
        supabase.from("team_members").select("full_name, role").eq("business_id", bizId),
      ]);
      setCustomers(custs || []);
      setServices(svcs || []);
      setTeamMembers(team || []);
      setLoading(false);
    }
    load();
  }, []);

  useEffect(() => {
    if (!selectedCustomer) {
      setCustomerPrices({});
      return;
    }
    fetch(`/api/pricing?customerId=${selectedCustomer.id}`)
      .then(res => res.json())
      .then(data => {
        const map: Record<string, number> = {};
        (data.prices || []).forEach((row: any) => { map[row.serviceId] = row.price; });
        setCustomerPrices(map);
        setSelectedServices([]);
      })
      .catch(() => setCustomerPrices({}));
  }, [selectedCustomer]);

  function toggleService(svc: any) {
    const exists = selectedServices.find(s => s.serviceId === svc.id);
    if (exists) setSelectedServices(prev => prev.filter(s => s.serviceId !== svc.id));
    else setSelectedServices(prev => [...prev, { serviceId: svc.id, name: svc.name, price: String(customerPrices[svc.id] ?? svc.default_price), isCustom: false }]);
  }

  function updateServicePrice(serviceId: string, price: string) {
    setSelectedServices(prev => prev.map(s => s.serviceId === serviceId ? { ...s, price } : s));
  }

  const allLineItems = [
    ...selectedServices,
    ...addons.filter(a => a.name && a.price).map(a => ({ serviceId: null, name: a.name, price: a.price, isCustom: true })),
  ];
  const total = allLineItems.reduce((s, item) => s + (parseFloat(item.price) || 0), 0);

  function buildScheduledFor() {
    if (!selectedDate) return null;
    const d = new Date(selectedDate);
    const [hours, mins] = timeStr.split(':').map(Number);
    d.setHours(hours, mins, 0, 0);
    return d.toISOString();
  }

  async function handleSchedule() {
    if (!selectedCustomer) { setError("Please select a customer"); return; }
    if (allLineItems.length === 0) { setError("Please select at least one service"); return; }
    if (!selectedDate) { setError("Please select a date"); return; }
    setSaving(true); setError(null);
    try {
      const res = await fetch("/api/jobs/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId: selectedCustomer.id, services: allLineItems, scheduledFor: buildScheduledFor(), assignedTo, notes, businessId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to schedule job");
      router.push("/dashboard/jobs");
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  }

  const filteredCustomers = customerSearch
    ? customers.filter(c => (c.full_name || c.name || '').toLowerCase().includes(customerSearch.toLowerCase()))
    : customers;

  if (loading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-8 h-8 border-2 border-[var(--line)] border-t-[var(--accent)] rounded-full animate-spin" />
    </div>
  );

  const stepLabels = ['Customer', 'Services & Date', 'Review'];
  const canAdvance1 = !!selectedCustomer;
  const canAdvance2 = allLineItems.length > 0 && !!selectedDate;

  return (
    <div className="p-4 lg:p-8 max-w-2xl mx-auto">
      <Link href="/dashboard/jobs" className="flex items-center gap-2 text-[#6B7490] text-sm hover:text-[var(--foreground)] transition mb-6">
        <ArrowLeft size={16} /> Back to Jobs
      </Link>

      <h1 className="font-bold text-[var(--foreground)] tracking-tight mb-1" >
        Schedule a Job
      </h1>
      <p className="text-[#6B7490] text-sm mb-6">Crew will see it on their phone. Card charges when they mark it done.</p>

      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-8">
        {stepLabels.map((label, i) => {
          const n = i + 1 as 1|2|3;
          const done = step > n;
          const active = step === n;
          return (
            <div key={i} className="flex items-center gap-2 flex-1">
              <div className={`flex items-center gap-2 ${active || done ? 'opacity-100' : 'opacity-40'}`}>
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all ${
                  done ? 'bg-[#3DBF7F] text-white' : active ? 'bg-[var(--foreground)] text-white' : 'bg-[#F8F9FC] border border-[var(--line)] text-[#6B7490]'
                }`}>
                  {done ? '✓' : n}
                </div>
                <span className={`text-xs font-semibold hidden sm:block ${active ? 'text-[var(--foreground)]' : 'text-[#6B7490]'}`}>{label}</span>
              </div>
              {i < 2 && <div className={`flex-1 h-px transition-all ${step > n ? 'bg-[#3DBF7F]' : 'bg-[var(--line)]'}`} />}
            </div>
          );
        })}
      </div>

      {/* ── STEP 1: CUSTOMER ── */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-5">
            <h2 className="font-semibold text-[var(--foreground)] mb-4">Who is this job for?</h2>

            <input
              type="text"
              placeholder="Search customers…"
              value={customerSearch}
              onChange={e => setCustomerSearch(e.target.value)}
              className="w-full px-4 py-3 border border-[var(--line)] rounded-xl text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[var(--foreground)] bg-[#F8F9FC] mb-4"
            />

            {customers.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-sm text-[#6B7490] mb-3">No customers yet.</p>
                <Link href="/dashboard/customers/new" className="text-sm font-semibold text-[var(--accent)] hover:underline">
                  Add your first customer →
                </Link>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto -mx-1 px-1">
                {filteredCustomers.map(c => {
                  const sel = selectedCustomer?.id === c.id;
                  const initials = (c.full_name || c.name || '?').split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
                  return (
                    <button key={c.id} onClick={() => setSelectedCustomer(c)}
                      className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border text-left transition-all min-h-[56px] ${
                        sel ? 'border-[var(--foreground)] bg-[rgba(14,17,23,0.04)]' : 'border-[var(--line)] hover:border-[var(--foreground)]/30 hover:bg-[#F8F9FC]'
                      }`}>
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${sel ? 'bg-[var(--foreground)] text-white' : 'bg-[rgba(79,142,247,0.1)] text-[#4F8EF7]'}`}>
                        {initials}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[var(--foreground)] truncate">{c.full_name || c.name}</p>
                        <p className="text-xs text-[#6B7490] truncate">{c.address || c.phone || '—'}</p>
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        {(c.card_status === 'active' || c.card_status === 'authorized') ? (
                          <span className="text-xs text-[#3DBF7F] font-semibold flex items-center gap-1">
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                            Card
                          </span>
                        ) : (
                          <span className="text-xs text-[#E8A020]">No card</span>
                        )}
                        {sel && <CheckCircle2 size={16} className="text-[var(--foreground)]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button onClick={() => { if (canAdvance1) setStep(2); }} disabled={!canAdvance1}
            className="w-full py-4 bg-[var(--foreground)] text-white font-bold rounded-2xl disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1a2130] transition">
            {selectedCustomer ? `Continue with ${selectedCustomer.full_name || selectedCustomer.name} →` : 'Select a customer to continue'}
          </button>
        </div>
      )}

      {/* ── STEP 2: SERVICES + DATE ── */}
      {step === 2 && (
        <div className="space-y-4">

          {/* Date calendar */}
          <div className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-5">
            <h2 className="font-semibold text-[var(--foreground)] mb-1">When?</h2>
            <p className="text-xs text-[#6B7490] mb-4">Pick a date and time for this job</p>
            <MiniCalendar selected={selectedDate} onChange={setSelectedDate} />
            {selectedDate && (
              <div className="mt-4 pt-4 border-t border-[var(--line)]">
                <label className="block text-xs font-bold tracking-widest uppercase text-[#6B7490] mb-2">Time</label>
                <input type="time" value={timeStr} onChange={e => setTimeStr(e.target.value)}
                  className="w-full px-4 py-3 border border-[var(--line)] rounded-xl text-sm text-[var(--foreground)] outline-none focus:border-[var(--foreground)] bg-white" />
                <p className="mt-2 text-sm text-[var(--foreground)] font-medium">
                  📅 {selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} at {timeStr}
                </p>
              </div>
            )}
          </div>

          {/* Services */}
          <div className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-5">
            <h2 className="font-semibold text-[var(--foreground)] mb-4">What services?</h2>
            <div className="space-y-2 mb-4">
              {services.map(svc => {
                const selected = selectedServices.find(s => s.serviceId === svc.id);
                return (
                  <div key={svc.id} className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border transition-all min-h-[56px] ${selected ? 'border-[var(--foreground)] bg-[rgba(14,17,23,0.03)]' : 'border-[var(--line)] hover:border-[var(--foreground)]/30'}`}>
                    <button onClick={() => toggleService(svc)} className="flex items-center gap-3 flex-1 text-left">
                      <span className="text-xl w-7 text-center">{svc.emoji}</span>
                      <span className="text-sm font-medium text-[var(--foreground)]">{svc.name}</span>
                    </button>
                    {selected ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#6B7490] text-sm">$</span>
                        <input type="number" value={selected.price} onChange={e => updateServicePrice(svc.id, e.target.value)}
                          className="w-20 px-2 py-1.5 border border-[var(--line)] rounded-lg text-sm text-right font-mono text-[var(--foreground)] outline-none focus:border-[var(--foreground)] bg-white"
                          onClick={e => e.stopPropagation()} />
                      </div>
                    ) : (
                      <span className="text-sm text-[#6B7490] font-mono">${customerPrices[svc.id] ?? svc.default_price}</span>
                    )}
                    <button onClick={() => toggleService(svc)}
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${selected ? 'bg-[var(--foreground)] border-[var(--foreground)] text-white' : 'border-[var(--line)] hover:border-[var(--foreground)]'}`}>
                      {selected && <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>}
                    </button>
                  </div>
                );
              })}
            </div>

            {addons.map((addon, i) => (
              <div key={i} className="flex items-center gap-2 mb-2">
                <input type="text" value={addon.name} onChange={e => setAddons(prev => prev.map((a, idx) => idx === i ? { ...a, name: e.target.value } : a))}
                  placeholder="Custom line item" className="flex-1 px-3 py-2.5 border border-[var(--line)] rounded-xl text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[var(--foreground)] bg-white" />
                <div className="flex items-center gap-1">
                  <span className="text-[#6B7490] text-sm">$</span>
                  <input type="number" value={addon.price} onChange={e => setAddons(prev => prev.map((a, idx) => idx === i ? { ...a, price: e.target.value } : a))}
                    placeholder="0" className="w-20 px-3 py-2.5 border border-[var(--line)] rounded-xl text-sm text-right font-mono text-[var(--foreground)] outline-none focus:border-[var(--foreground)] bg-white" />
                </div>
                <button onClick={() => setAddons(prev => prev.filter((_, idx) => idx !== i))} className="p-2 text-[#6B7490] hover:text-[#E05252] transition">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <button onClick={() => setAddons(prev => [...prev, { name: '', price: '' }])}
              className="flex items-center gap-2 text-sm text-[#6B7490] hover:text-[var(--foreground)] transition mt-2">
              <Plus size={14} /> Add custom line item
            </button>
          </div>

          {/* Crew assignment */}
          {teamMembers.length > 0 && (
            <div className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-5">
              <h2 className="font-semibold text-[var(--foreground)] mb-4">Assign to crew member</h2>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setAssignedTo('')}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${!assignedTo ? 'bg-[var(--foreground)] text-white border-[var(--foreground)]' : 'border-[var(--line)] text-[#6B7490] hover:border-[var(--foreground)]/30'}`}>
                  Unassigned
                </button>
                {teamMembers.map((m, i) => (
                  <button key={i} onClick={() => setAssignedTo(m.full_name)}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all flex items-center gap-2 ${assignedTo === m.full_name ? 'text-white border-transparent' : 'border-[var(--line)] text-[#6B7490] hover:border-[var(--foreground)]/30'}`}
                    style={assignedTo === m.full_name ? { background: CREW_COLORS[i % CREW_COLORS.length] } : {}}>
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ background: CREW_COLORS[i % CREW_COLORS.length] }}>
                      {m.full_name.charAt(0)}
                    </span>
                    {m.full_name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-5">
            <h2 className="font-semibold text-[var(--foreground)] mb-3">Notes for crew <span className="text-[#6B7490] font-normal text-xs ml-1">optional</span></h2>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Gate code, special instructions, access notes…"
              rows={2} className="w-full px-4 py-3 border border-[var(--line)] rounded-xl text-sm text-[var(--foreground)] placeholder-[#9BA3B8] outline-none focus:border-[var(--foreground)] bg-white resize-none" />
          </div>

          <div className="flex gap-3">
            <button onClick={() => setStep(1)} className="px-6 py-4 border border-[var(--line)] text-[#6B7490] font-semibold rounded-2xl hover:bg-[#F8F9FC] transition">
              ← Back
            </button>
            <button onClick={() => { if (canAdvance2) setStep(3); setError(null); }} disabled={!canAdvance2}
              className="flex-1 py-4 bg-[var(--foreground)] text-white font-bold rounded-2xl disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1a2130] transition">
              Review Job →
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 3: REVIEW ── */}
      {step === 3 && selectedCustomer && selectedDate && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[var(--line)] shadow-sm p-6 space-y-4">
            <h2 className="font-semibold text-[var(--foreground)]">Job Summary</h2>

            <div className="flex items-center gap-3 p-4 bg-[#F8F9FC] rounded-xl">
              <div className="w-10 h-10 rounded-full bg-[rgba(79,142,247,0.1)] text-[#4F8EF7] flex items-center justify-center text-sm font-bold">
                {(selectedCustomer.full_name || selectedCustomer.name || '?').charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="font-semibold text-[var(--foreground)]">{selectedCustomer.full_name || selectedCustomer.name}</p>
                <p className="text-xs text-[#6B7490]">{selectedCustomer.address || selectedCustomer.phone || '—'}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-4 bg-[#F8F9FC] rounded-xl">
              <div className="w-10 h-10 rounded-full bg-[rgba(201,168,76,0.1)] text-[var(--accent)] flex items-center justify-center">
                📅
              </div>
              <div>
                <p className="font-semibold text-[var(--foreground)]">
                  {selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                </p>
                <p className="text-xs text-[#6B7490]">at {timeStr}{assignedTo ? ` · ${assignedTo}` : ''}</p>
              </div>
            </div>

            <div className="space-y-2">
              {allLineItems.map((item, i) => (
                <div key={i} className="flex justify-between text-sm py-1.5 border-b border-[var(--line)] last:border-0">
                  <span className="text-[var(--foreground)]">{item.name}</span>
                  <span className="font-mono font-semibold text-[var(--foreground)]">${parseFloat(item.price).toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 font-bold">
                <span className="text-[var(--foreground)]">Total</span>
                <span className="font-mono text-2xl text-[var(--accent)]">${total.toFixed(2)}</span>
              </div>
            </div>

            {notes && (
              <div className="p-3 bg-[#F8F9FC] rounded-xl text-sm text-[#6B7490] border border-[var(--line)]">
                📝 {notes}
              </div>
            )}
          </div>

          {error && (
            <div className="px-4 py-3 bg-[rgba(224,82,82,0.08)] border border-[rgba(224,82,82,0.2)] rounded-xl text-sm text-[#E05252]">
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={() => setStep(2)} className="px-6 py-4 border border-[var(--line)] text-[#6B7490] font-semibold rounded-2xl hover:bg-[#F8F9FC] transition">
              ← Edit
            </button>
            <button onClick={handleSchedule} disabled={saving}
              className="sv-btn sv-btn-primary flex-1">
              {saving ? 'Scheduling…' : `Schedule · $${total.toFixed(2)}`}
            </button>
          </div>
          <p className="text-xs text-[#6B7490] text-center">Card will only be charged when crew marks the job done.</p>
        </div>
      )}
    </div>
  );
}
