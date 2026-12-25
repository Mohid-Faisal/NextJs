"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Globe2, Loader2, MessageSquarePlus, Pause, Play, Shuffle, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CustomerReview, ReviewSummary } from "@/lib/reviews";

const COUNTRY_OPTIONS = [
  ["Pakistan", "PK"], ["United Arab Emirates", "AE"], ["United Kingdom", "GB"], ["United States", "US"],
  ["Canada", "CA"], ["Germany", "DE"], ["Spain", "ES"], ["Netherlands", "NL"], ["Turkey", "TR"],
  ["Malaysia", "MY"], ["Singapore", "SG"], ["Saudi Arabia", "SA"], ["Qatar", "QA"], ["Australia", "AU"],
  ["Nigeria", "NG"], ["South Africa", "ZA"], ["Kenya", "KE"], ["Other", ""],
] as const;

const SERVICE_OPTIONS = [
  "Rate Cards & Zones", "Remote Area Check", "Public Tracking", "Multi-Branch ERP",
  "Double-Entry Accounting", "Air & Sea Cargo", "Performance", "Analytics", "Support Team", "Security",
];
const RATING_LABELS: Record<number, string> = { 1: "Needs improvement", 2: "Fair", 3: "Good", 4: "Very good", 5: "Excellent" };
const AVATAR_TONES = ["bg-blue-100 text-[#0057FF]", "bg-indigo-100 text-indigo-700", "bg-sky-100 text-sky-700", "bg-emerald-100 text-emerald-700", "bg-amber-100 text-amber-700"];
const INITIAL_FORM = { name: "", company: "", selectedCountry: "Pakistan", customCountry: "", city: "", serviceUsed: "Rate Cards & Zones", comment: "" };
const FIELD_CLASS = "h-9 rounded-lg border-blue-200 bg-[#F8FBFF] text-xs sm:text-sm text-[#0B1F3A]";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CS";
  return (parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts[parts.length - 1][0]}`).toUpperCase();
}

function StarRow({ value, sizeClass = "w-3.5 h-3.5" }: { value: number; sizeClass?: string }) {
  return (
    <>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${sizeClass} ${n <= value ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
      ))}
    </>
  );
}

function ReviewCard({ item, index }: { item: CustomerReview; index: number }) {
  return (
    <article className="w-[330px] sm:w-[370px] shrink-0 flex flex-col justify-between rounded-2xl border border-blue-200/80 bg-white p-5 shadow-[0_6px_24px_-12px_rgba(11,31,58,0.08)] hover:-translate-y-0.5 hover:border-[#0057FF]/50 hover:shadow-[0_16px_34px_-14px_rgba(0,87,255,0.16)] transition-all duration-200">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-0.5" aria-label={`${item.rating} out of 5 stars`}><StarRow value={item.rating} /></div>
          <span className="rounded-full bg-[#F0F6FF] border border-blue-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#0057FF] truncate max-w-[165px]">
            {item.serviceUsed}
          </span>
        </div>
        <p className="text-[13px] sm:text-sm text-[#334155] leading-[1.6] line-clamp-4">&ldquo;{item.comment}&rdquo;</p>
      </div>
      <div className="mt-4 pt-3.5 border-t border-blue-100 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold ${AVATAR_TONES[index % AVATAR_TONES.length]}`}>
            {getInitials(item.name)}
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] truncate">{item.name}</p>
            <p className="text-[11px] text-[#475569] truncate">{[item.role, item.company].filter(Boolean).join(" · ") || "Verified Customer"}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 shrink-0 rounded-full bg-slate-50 border border-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-[#0B1F3A]">
          {item.countryCode && <span className="text-[#0057FF] font-bold">{item.countryCode}</span>}
          <span className="truncate max-w-[100px]">{item.city ? `${item.city}, ${item.country}` : item.country}</span>
        </span>
      </div>
    </article>
  );
}

export function ReviewsSection({ initialReviews, initialSummary }: { initialReviews: CustomerReview[]; initialSummary: ReviewSummary }) {
  const shouldReduceMotion = useReducedMotion();
  const [reviews, setReviews] = useState(initialReviews);
  const [summary, setSummary] = useState(initialSummary);
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const filteredReviews = useMemo(
    () => (ratingFilter === null ? reviews : reviews.filter((r) => Math.round(r.rating) === ratingFilter)),
    [reviews, ratingFilter]
  );
  const activeStars = hoverRating ?? rating;
  const setField = (key: keyof typeof INITIAL_FORM, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleShuffle = () =>
    setReviews((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const countryName = form.selectedCountry === "Other" ? form.customCountry.trim() : form.selectedCountry;
    const countryCode = COUNTRY_OPTIONS.find(([label]) => label === form.selectedCountry)?.[1] ?? "";
    if (form.name.trim().length < 2) return toast.error("Please enter your name.");
    if (!countryName || countryName.length < 2) return toast.error("Please select or enter your country.");
    if (form.comment.trim().length < 10) return toast.error("Please write at least 10 characters for your review.");

    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(), role: "", company: form.company.trim(), city: form.city.trim(),
          country: countryName, countryCode, rating, serviceUsed: form.serviceUsed, comment: form.comment.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(data.error || "Unable to submit review.");
      if (Array.isArray(data.reviews)) setReviews(data.reviews);
      if (data.summary) setSummary(data.summary);
      toast.success("Thank you for sharing your review!");
      setForm((prev) => ({ ...INITIAL_FORM, selectedCountry: prev.selectedCountry, serviceUsed: prev.serviceUsed }));
      setRating(5);
      setRatingFilter(null);
      setFormOpen(false);
    } catch {
      toast.error("Unable to submit review right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const pillClass = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
      active ? "bg-[#0057FF] text-white shadow-xs" : "bg-white border border-blue-200/80 text-[#475569] hover:text-[#0B1F3A] hover:border-blue-300"
    }`;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#0057FF]">
              <span className="h-[2px] w-5 bg-[#0057FF]" aria-hidden="true" />Customer Reviews &amp; Ratings
            </span>
            <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.08] tracking-[-0.03em]">
              Trusted by courier teams across borders.
            </h2>
            <p className="text-sm sm:text-base text-[#475569] leading-[1.55] max-w-[54ch]">
              Live feedback from freight coordinators, parcel dispatchers, and accounting teams operating PSS worldwide. Hover any card to pause.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setRatingFilter(null)} className={pillClass(ratingFilter === null)}>All ({summary.totalCount})</button>
            {[5, 4, 3, 2, 1].map((stars) => {
              const count = summary.breakdown[stars as 1 | 2 | 3 | 4 | 5] ?? 0;
              if (count === 0 && ratingFilter !== stars) return null;
              return (
                <button key={stars} type="button" onClick={() => setRatingFilter((p) => (p === stars ? null : stars))} className={pillClass(ratingFilter === stars)}>
                  <span>{stars}</span><Star className="w-3 h-3 fill-amber-400 text-amber-400" /><span className="opacity-80">({count})</span>
                </button>
              );
            })}
            <button type="button" onClick={handleShuffle} title="Randomize review order" className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:border-[#0057FF] hover:text-[#0057FF] transition-all active:scale-95 cursor-pointer">
              <Shuffle className="w-3.5 h-3.5" /><span>Shuffle</span>
            </button>
            <button type="button" onClick={() => setPaused((p) => !p)} title={paused ? "Resume conveyor" : "Pause conveyor"} className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] hover:border-[#0057FF] hover:text-[#0057FF] transition-all active:scale-95 cursor-pointer">
              {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}<span>{paused ? "Resume" : "Pause"}</span>
            </button>
            <button type="button" onClick={() => setFormOpen((p) => !p)} className="inline-flex items-center gap-1.5 rounded-full bg-[#0B1F3A] hover:bg-[#0057FF] px-4 py-1.5 text-xs font-semibold text-white transition-all active:scale-95 cursor-pointer shadow-xs">
              {formOpen ? <X className="w-3.5 h-3.5" /> : <MessageSquarePlus className="w-3.5 h-3.5" />}<span>{formOpen ? "Close form" : "Write a review"}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-blue-200/80 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(11,31,58,0.1)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-4xl font-extrabold tracking-[-0.03em] text-[#0B1F3A] tabular-nums">{summary.averageRating.toFixed(1)}</span>
                <span className="text-sm font-semibold text-[#475569]">/ 5.0</span>
              </div>
              <div className="flex items-center gap-1 mt-1"><StarRow value={Math.round(summary.averageRating)} sizeClass="w-4 h-4" /></div>
              <p className="mt-1 text-xs text-[#475569]">Based on <span className="font-semibold text-[#0B1F3A]">{summary.totalCount}</span> customer reviews</p>
            </div>
            <div className="inline-flex flex-col items-end text-right">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200/80 px-3 py-1 text-xs font-semibold text-[#0057FF]">
                <Globe2 className="w-3.5 h-3.5" />{summary.countriesCount} Countries
              </span>
              <span className="text-[11px] text-[#475569] mt-1">Verified dispatch teams</span>
            </div>
          </div>
          <div className="space-y-1 pt-2 border-t border-blue-100">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = summary.breakdown[star as 1 | 2 | 3 | 4 | 5] ?? 0;
              const pct = summary.totalCount > 0 ? Math.round((count / summary.totalCount) * 100) : 0;
              return (
                <button key={star} type="button" onClick={() => setRatingFilter((p) => (p === star ? null : star))} className="w-full flex items-center gap-2 text-xs group cursor-pointer">
                  <span className="w-7 text-left font-semibold text-[#0B1F3A] tabular-nums">{star} ★</span>
                  <div className="flex-1 h-1.5 rounded-full bg-blue-50 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#0057FF] to-sky-400 transition-all duration-300" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-7 text-right text-[#475569] tabular-nums group-hover:text-[#0057FF]">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {formOpen && (
          <motion.div
            key="review-form"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="rounded-2xl border border-blue-200 bg-white p-4 sm:p-5 shadow-[0_14px_40px_-14px_rgba(0,87,255,0.14)] max-w-4xl mx-auto"
          >
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-blue-100">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#0B1F3A]">Write a quick review</h3>
                  <span className="text-xs text-[#475569] hidden sm:inline">· Updates live rating immediately</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5" role="radiogroup" aria-label="Star rating">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button key={star} type="button" onClick={() => setRating(star)} onMouseEnter={() => setHoverRating(star)} onMouseLeave={() => setHoverRating(null)} aria-label={`Rate ${star} out of 5 stars`} className="p-0.5 transition-transform hover:scale-115 active:scale-95 cursor-pointer">
                        <Star className={`w-5 h-5 transition-colors ${star <= activeStars ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-semibold text-[#0057FF] min-w-[72px]">{RATING_LABELS[activeStars]}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="review-name" className="text-[11px] font-semibold text-[#0B1F3A]">Name *</Label>
                  <Input id="review-name" value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="Your name" required className={FIELD_CLASS} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="review-company" className="text-[11px] font-semibold text-[#0B1F3A]">Company / Role</Label>
                  <Input id="review-company" value={form.company} onChange={(e) => setField("company", e.target.value)} placeholder="Company or role" className={FIELD_CLASS} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-[#0B1F3A]">Country *</Label>
                  <Select value={form.selectedCountry} onValueChange={(v) => setField("selectedCountry", v)}>
                    <SelectTrigger className={`w-full ${FIELD_CLASS}`}><SelectValue placeholder="Country" /></SelectTrigger>
                    <SelectContent className="bg-white text-[#0B1F3A] border-blue-200">
                      {COUNTRY_OPTIONS.map(([label]) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-[#0B1F3A]">Feature used</Label>
                  <Select value={form.serviceUsed} onValueChange={(v) => setField("serviceUsed", v)}>
                    <SelectTrigger className={`w-full ${FIELD_CLASS}`}><SelectValue placeholder="Feature used" /></SelectTrigger>
                    <SelectContent className="bg-white text-[#0B1F3A] border-blue-200">
                      {SERVICE_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3 space-y-1">
                  <Label htmlFor={form.selectedCountry === "Other" ? "review-custom-country" : "review-city"} className="text-[11px] font-semibold text-[#0B1F3A]">
                    {form.selectedCountry === "Other" ? "Country *" : "City"}
                  </Label>
                  <Input
                    id={form.selectedCountry === "Other" ? "review-custom-country" : "review-city"}
                    value={form.selectedCountry === "Other" ? form.customCountry : form.city}
                    onChange={(e) => setField(form.selectedCountry === "Other" ? "customCountry" : "city", e.target.value)}
                    placeholder={form.selectedCountry === "Other" ? "Enter country" : "e.g., Karachi"}
                    required={form.selectedCountry === "Other"}
                    className={FIELD_CLASS}
                  />
                </div>
                <div className="sm:col-span-6 space-y-1">
                  <Label htmlFor="review-comment" className="text-[11px] font-semibold text-[#0B1F3A]">Your review *</Label>
                  <Textarea id="review-comment" value={form.comment} onChange={(e) => setField("comment", e.target.value)} placeholder="Share your feedback about speed, tracking, rates, or support..." rows={1} required className="min-h-9 py-2 rounded-lg border-blue-200 bg-[#F8FBFF] text-xs sm:text-sm text-[#0B1F3A] resize-none" />
                </div>
                <div className="sm:col-span-3 flex items-center justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setFormOpen(false)} className="h-9 px-3 rounded-lg border-blue-200 text-xs text-[#0B1F3A] cursor-pointer">Cancel</Button>
                  <Button type="submit" disabled={submitting} className="h-9 px-4 rounded-lg bg-[#0057FF] hover:bg-[#0046D5] text-xs text-white font-semibold cursor-pointer flex-1 sm:flex-initial">
                    {submitting ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Saving...</> : "Publish"}
                  </Button>
                </div>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative conveyor-wrapper overflow-hidden py-2">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-16 z-10 bg-gradient-to-r from-[#EAF2FF] to-transparent" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-16 z-10 bg-gradient-to-l from-[#E8F1FF] to-transparent" aria-hidden="true" />
        {filteredReviews.length === 0 ? (
          <div className="rounded-2xl border border-blue-200/80 bg-white p-8 text-center text-sm text-[#475569]">
            No reviews match this star rating yet. Be the first to add one!
          </div>
        ) : filteredReviews.length >= 2 && !paused ? (
          <div className="flex gap-4 w-max animate-conveyor" style={{ "--conveyor-duration": `${Math.max(22, filteredReviews.length * 4.5)}s` } as React.CSSProperties}>
            {["a", "b"].flatMap((prefix) => filteredReviews.map((item, idx) => <ReviewCard key={`${prefix}-${item.id}`} item={item} index={idx} />))}
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-2 px-1">
            {filteredReviews.map((item, idx) => <ReviewCard key={item.id} item={item} index={idx} />)}
          </div>
        )}
      </div>
    </div>
  );
}
