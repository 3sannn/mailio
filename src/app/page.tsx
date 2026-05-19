"use client";

import { useState, useEffect } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search, Upload, ArrowRight, Activity,
  AlertCircle, CheckCircle2,
  X, Inbox, LayoutList, Settings, LogIn,
  Mail, Loader2, FileText, Copy, LogOut, Zap
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { FileUpload } from "@/components/file-upload";
import { AuthModal } from "@/components/auth-modal";
import { toast } from "sonner";

type AnalysisResult = {
  query: string;
  score: number;
  prediction: string;
  validation: string;
  domain_health: string;
  insight: string;
  provider?: string;
  dmarc?: string;
  mx_records?: string[];
};

function ScoreRing({ score }: { score: number }) {
  const color =
    score > 75 ? "#065F46" : score > 45 ? "#78350F" : "#7F1D1D";
  const bg =
    score > 75 ? "#ECFDF5" : score > 45 ? "#FFFBEB" : "#FEF2F2";
  return (
    <div
      className="flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold flex-shrink-0"
      style={{ background: bg, color, border: `1.5px solid ${color}22` }}
    >
      {score}
    </div>
  );
}

const FREE_LIMIT = 15;

function UpgradeModal({ onClose, onSignIn }: { onClose: () => void; onSignIn: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white border border-border rounded-xl shadow-lg p-8 max-w-sm w-full mx-4 space-y-5"
      >
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-foreground">Free limit reached</h2>
          <p className="text-sm text-muted-foreground">
            You've used all {FREE_LIMIT} free analyses. Upgrade to Pro for unlimited access.
          </p>
        </div>
        <div className="space-y-3 border border-border rounded-lg p-4 bg-muted/30">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Pro Plan</p>
          <ul className="space-y-1.5 text-sm text-foreground">
            {["Unlimited analyses", "Bulk CSV processing", "Full DMARC + DKIM reports", "API access"].map(f => (
              <li key={f} className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0" />{f}
              </li>
            ))}
          </ul>
          <p className="text-base font-semibold text-foreground pt-1">$29 / month</p>
        </div>
        <div className="flex gap-2">
          <Button className="flex-1 h-9 text-sm">Upgrade to Pro</Button>
          <Button variant="outline" className="h-9 text-sm px-4" onClick={onClose}>Maybe later</Button>
        </div>
      </motion.div>
    </div>
  );
}

function ResultCard({ res, delay = 0 }: { res: AnalysisResult; delay?: number }) {
  const isHigh = res.score > 75;
  const isMid = res.score > 45 && res.score <= 75;
  const chipClass = isHigh ? "score-chip-high" : isMid ? "score-chip-mid" : "score-chip-low";
  const outreachVerdict = isHigh ? "Safe to Contact" : isMid ? "Proceed with Caution" : "Do Not Contact";
  const mxHosts = res.mx_records?.filter(Boolean) ?? [];
  const verdictIcon = isHigh
    ? <CheckCircle2 className="h-3.5 w-3.5" />
    : isMid
    ? <AlertCircle className="h-3.5 w-3.5" />
    : <X className="h-3.5 w-3.5" />;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay }}
      className="paper-card flex flex-col"
    >
      {/* Header */}
      <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-3 border-b border-border">
        <div className="flex items-center gap-3 min-w-0">
          <ScoreRing score={res.score} />
          <div className="min-w-0">
            <p className="mono-value text-sm text-foreground font-medium truncate" title={res.query}>{res.query}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Deliverability {res.score}/100</p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium flex-shrink-0 ${chipClass}`}>
          {verdictIcon}{outreachVerdict}
        </span>
      </div>

      {/* Signal grid */}
      <div className="px-5 py-3 grid grid-cols-2 gap-x-6 gap-y-3 border-b border-border">
        {[
          { label: "Email Type", value: res.validation },
          { label: "Domain Health", value: res.domain_health },
          { label: "DMARC Policy", value: res.dmarc || "Not configured" },
          { label: "Mail Servers", value: res.mx_records?.length ? `${res.mx_records.length} MX records` : "None found" },
        ].map(({ label, value }) => (
          <div key={label}>
            <span className="text-[11px] text-muted-foreground uppercase tracking-wider block mb-0.5">{label}</span>
            <span className="text-xs font-medium text-foreground">{value}</span>
          </div>
        ))}
      </div>

      {/* Deliverability bar */}
      <div className="px-5 py-3 border-b border-border">
        <div className="flex justify-between items-center mb-1.5">
          <span className="text-[11px] text-muted-foreground uppercase tracking-wider">Deliverability Score</span>
          <span className="text-xs font-semibold text-foreground">{res.score}/100</span>
        </div>
        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${res.score}%` }}
            transition={{ duration: 0.6, delay: delay + 0.1, ease: "easeOut" }}
            className={`h-full rounded-full ${isHigh ? "bg-emerald-500" : isMid ? "bg-amber-500" : "bg-red-400"}`}
          />
        </div>
      </div>

      {/* Insight */}
      <div className="px-5 py-4">
        <p className="text-xs text-muted-foreground leading-relaxed">
          <span className="font-semibold text-foreground">Analysis — </span>{res.insight}
        </p>
      </div>
    </motion.div>
  );
}

type ActivePage = "dashboard" | "outreach" | "lists" | "settings";

/* ─── Placeholder Pages ─────────────────────────── */

/* ─── Outreach Page ─────────────────────────────────────────── */
function OutreachPage({ results }: { results: AnalysisResult[] }) {
  const topPicks  = results.filter(r => r.score > 75);
  const uncertain = results.filter(r => r.score > 45 && r.score <= 75);
  const skip      = results.filter(r => r.score <= 45);

  const copyEmail = (email: string) => {
    navigator.clipboard.writeText(email).then(() =>
      toast.success("Copied to clipboard", { description: email })
    );
  };

  if (results.length === 0) {
    return (
      <div className="py-20 text-center space-y-2">
        <Inbox className="h-8 w-8 text-muted-foreground/30 mx-auto" />
        <p className="text-sm font-medium text-foreground">No contacts yet</p>
        <p className="text-xs text-muted-foreground">Analyze emails on the Dashboard — qualified contacts appear here automatically.</p>
      </div>
    );
  }

  const ContactRow = ({ r, tier }: { r: AnalysisResult; tier: "high" | "mid" | "low" }) => (
    <div className="paper-card px-5 py-3.5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <ScoreRing score={r.score} />
        <div className="min-w-0">
          <p className="mono-value text-sm font-medium text-foreground truncate">{r.query}</p>
          <p className="text-xs text-muted-foreground">{r.provider || "Unknown"} · DMARC: {r.dmarc || "None"}</p>
        </div>
      </div>
      <button
        onClick={() => copyEmail(r.query)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground border border-border rounded-md px-2.5 py-1.5 flex-shrink-0 transition-colors hover:bg-muted/50"
      >
        <Copy className="h-3 w-3" />Copy
      </button>
    </div>
  );

  const Section = ({ label, items, tier, chip }: { label: string; items: AnalysisResult[]; tier: "high" | "mid" | "low"; chip: string }) =>
    items.length > 0 ? (
      <div className="space-y-2">
        <div className="flex items-center gap-2 mb-3">
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${chip}`}>{label}</span>
          <span className="text-xs text-muted-foreground">{items.length} contact{items.length !== 1 ? "s" : ""}</span>
        </div>
        {items.map((r, i) => <ContactRow key={i} r={r} tier={tier} />)}
      </div>
    ) : null;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-medium text-foreground">Outreach</h2>
        <p className="text-sm text-muted-foreground">Your analyzed contacts, grouped by outreach readiness.</p>
      </div>
      <Section label="Safe to Contact" items={topPicks}  tier="high" chip="score-chip-high" />
      <Section label="Proceed with Caution" items={uncertain} tier="mid"  chip="score-chip-mid" />
      <Section label="Do Not Contact" items={skip}      tier="low"  chip="score-chip-low" />
    </div>
  );
}

/* ─── Lists Page ─────────────────────────────────────────────── */
function ListsPage({
  queueItems,
  onNavigateToDashboard,
}: {
  queueItems: { id: number; name: string; progress: number; status: string }[];
  onNavigateToDashboard: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-medium text-foreground">Lists</h2>
          <p className="text-sm text-muted-foreground">CSV batches you have uploaded for bulk analysis.</p>
        </div>
        <Button size="sm" className="gap-1.5" onClick={onNavigateToDashboard}>
          <Upload className="h-3.5 w-3.5" />New Upload
        </Button>
      </div>

      {queueItems.length === 0 ? (
        <div className="py-16 text-center space-y-2">
          <FileText className="h-8 w-8 text-muted-foreground/30 mx-auto" />
          <p className="text-sm text-muted-foreground">No lists yet. Upload a CSV from the Dashboard.</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={onNavigateToDashboard}>Go to Dashboard</Button>
        </div>
      ) : (
        <div className="space-y-2">
          {queueItems.map(item => (
            <div key={item.id} className="paper-card px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{item.name}</p>
                  {item.status === "Processing" && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 max-w-[120px] h-1 bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-amber-400 rounded-full transition-all" style={{ width: `${item.progress}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground">{item.progress}%</span>
                    </div>
                  )}
                </div>
              </div>
              <span className={`text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${
                item.status === "Completed" ? "score-chip-high" :
                item.status === "Processing" ? "score-chip-mid" :
                "bg-muted text-muted-foreground border border-border"
              }`}>
                {item.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Settings Page ──────────────────────────────────────────── */
function SettingsPage({
  user,
  usageCount,
  onSignOut,
  onSignIn,
}: {
  user: { id: string; email?: string } | null;
  usageCount: number;
  onSignOut: () => void;
  onSignIn: () => void;
}) {
  const FREE_LIMIT_INNER = 15;
  const remaining = FREE_LIMIT_INNER - usageCount;
  const usagePct  = Math.min((usageCount / FREE_LIMIT_INNER) * 100, 100);

  return (
    <div className="max-w-lg space-y-8">
      <div>
        <h2 className="text-xl font-medium text-foreground">Settings</h2>
        <p className="text-sm text-muted-foreground">Account and API configuration.</p>
      </div>

      {/* Account */}
      <div className="space-y-1 border-b border-border pb-6">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Account</p>
        {user ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">{user.email || "—"}</p>
                <p className="text-xs text-muted-foreground mt-0.5">Free plan</p>
              </div>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-muted border border-border text-muted-foreground">Free</span>
            </div>
            <Button variant="outline" size="sm" className="gap-2 h-8 text-xs" onClick={onSignOut}>
              <LogOut className="h-3.5 w-3.5" />Sign Out
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Not signed in.</p>
            <Button size="sm" className="gap-2 h-8 text-xs" onClick={onSignIn}>
              <LogIn className="h-3.5 w-3.5" />Sign In
            </Button>
          </div>
        )}
      </div>

      {/* Usage */}
      <div className="space-y-3 border-b border-border pb-6">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Usage</p>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-foreground">{usageCount} of {FREE_LIMIT_INNER} analyses used</span>
            <span className={remaining === 0 ? "text-red-500 font-medium" : "text-muted-foreground"}>
              {remaining > 0 ? `${remaining} remaining` : "Limit reached"}
            </span>
          </div>
          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                usagePct >= 100 ? "bg-red-400" : usagePct >= 70 ? "bg-amber-400" : "bg-emerald-500"
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </div>
        {remaining === 0 && (
          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
            <div className="flex items-start gap-2">
              <Zap className="h-4 w-4 text-foreground mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-foreground">Upgrade to Pro — $29/month</p>
                <p className="text-xs text-muted-foreground mt-0.5">Unlimited analyses, bulk CSV, full API access.</p>
              </div>
            </div>
            <Button size="sm" className="h-8 text-xs gap-1.5"><Zap className="h-3.5 w-3.5" />Upgrade to Pro</Button>
          </div>
        )}
      </div>

      {/* API */}
      <div className="space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">API</p>
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Backend Endpoint</label>
          <Input
            defaultValue={process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"}
            readOnly
            className="max-w-sm bg-muted/30 border-border text-sm font-mono text-muted-foreground"
          />
          <p className="text-xs text-muted-foreground">FastAPI backend · v1.0.0</p>
        </div>
      </div>

      <div className="pt-2 border-t border-border">
        <p className="text-xs text-muted-foreground">
          Mailio Intelligence API v1.0.0 · Built with FastAPI & Next.js 16
        </p>
      </div>
    </div>
  );
}

/* ─── Main Dashboard ─────────────────────────────── */

export default function Dashboard() {
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [activePage, setActivePage] = useState<ActivePage>("dashboard");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<AnalysisResult[]>([]);
  const [queueItems, setQueueItems] = useState<{ id: number; name: string; progress: number; status: string }[]>([]);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [usageCount, setUsageCount] = useState(0);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const supabase = createClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setUser(data.session.user as SupabaseUser);
        const saved = parseInt(localStorage.getItem(`mailio_usage_${data.session.user.id}`) || "0", 10);
        setUsageCount(saved);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser(session.user as SupabaseUser);
        const saved = parseInt(localStorage.getItem(`mailio_usage_${session.user.id}`) || "0", 10);
        setUsageCount(saved);
      } else {
        setUser(null);
        setUsageCount(0);
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setUsageCount(0);
    setResults([]);
  };

  const incrementUsage = (userId: string) => {
    const next = usageCount + 1;
    setUsageCount(next);
    localStorage.setItem(`mailio_usage_${userId}`, String(next));
  };

  const handleBulkUpload = async (files: File[], data?: any[]) => {
    const file = files[0];
    const newItem = { id: Date.now(), name: file.name, progress: 0, status: "Processing" };
    setQueueItems(prev => [newItem, ...prev]);

    if (data && data.length > 0) {
      const queries = data
        .map((row: any) => row.email || row.Email || row.domain || Object.values(row)[0])
        .filter(Boolean)
        .slice(0, 50) as string[];

      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
        const res = await fetch(`${apiUrl}/api/v1/intelligence/analyze/bulk`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ queries }),
        });
        const json = await res.json();
        toast.success(`Queued ${queries.length} targets`, { description: `Job ID: ${json.job_id}` });
      } catch {
        toast.error("Could not connect to backend");
      }
    }

    let p = 0;
    const interval = setInterval(() => {
      p += 12;
      setQueueItems(prev =>
        prev.map(item =>
          item.id === newItem.id
            ? { ...item, progress: Math.min(p, 100), status: p >= 100 ? "Completed" : "Processing" }
            : item
        )
      );
      if (p >= 100) clearInterval(interval);
    }, 400);
  };

  const handleAnalyze = async () => {
    if (!searchQuery.trim()) return;
    if (!user) { setIsAuthOpen(true); return; }
    if (usageCount >= FREE_LIMIT) { setShowUpgrade(true); return; }
    setIsAnalyzing(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
      const res = await fetch(`${apiUrl}/api/v1/intelligence/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery.trim() }),
      });
      const data = await res.json();
      if (data.result) {
        setResults(prev => [{ query: searchQuery.trim(), ...data.result }, ...prev]);
        setSearchQuery("");
        incrementUsage(user.id);
      }
    } catch {
      toast.error("Backend offline", { description: "Make sure the FastAPI server is running on port 8000." });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const nav: { id: ActivePage; label: string; icon: React.ReactNode }[] = [
    { id: "dashboard", label: "Dashboard", icon: <Activity className="h-4 w-4" /> },
    { id: "outreach", label: "Outreach", icon: <Inbox className="h-4 w-4" /> },
    { id: "lists", label: "Lists", icon: <LayoutList className="h-4 w-4" /> },
    { id: "settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* ── Navigation ── */}
      <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="max-w-screen-xl mx-auto flex h-14 items-center justify-between px-6">
          {/* Logo */}
          <div className="flex items-center gap-7">
            <div className="flex items-center gap-2.5">
              <div className="h-6 w-6 rounded bg-foreground flex items-center justify-center">
                <Activity className="h-3.5 w-3.5 text-background" />
              </div>
              <span className="text-base font-semibold tracking-tight text-foreground">Mailio</span>
            </div>

            {/* Nav links */}
            <nav className="hidden md:flex items-center gap-1">
              {nav.map(item => (
                <button
                  key={item.id}
                  onClick={() => setActivePage(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                    activePage === item.id
                      ? "bg-muted text-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-3">
            {user ? (
              <>
                <span className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground border border-border rounded-full px-3 py-1">
                  <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${usageCount >= FREE_LIMIT ? 'bg-red-400' : 'bg-emerald-500'}`} />
                  {usageCount}/{FREE_LIMIT} free
                </span>
                <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground h-8 px-3" onClick={handleSignOut}>
                  Sign Out
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" className="gap-1.5 text-sm text-muted-foreground hover:text-foreground" onClick={() => setIsAuthOpen(true)}>
                <LogIn className="h-4 w-4" />Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* ── Page Content ── */}
      <main className="max-w-screen-xl mx-auto px-6 py-10">
        <AnimatePresence mode="wait">
          {activePage !== "dashboard" ? (
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              {activePage === "outreach" && <OutreachPage results={results} />}
              {activePage === "lists" && <ListsPage queueItems={queueItems} onNavigateToDashboard={() => setActivePage("dashboard")} />}
              {activePage === "settings" && <SettingsPage user={user} usageCount={usageCount} onSignOut={handleSignOut} onSignIn={() => setIsAuthOpen(true)} />}
            </motion.div>
          ) : (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-12"
            >
              {/* ── Hero + Intake ── */}
              <section className="flex flex-col md:flex-row gap-8 items-start">
                {/* Left: heading + tabs */}
                <div className="flex-1 space-y-6">
                  <div className="space-y-1.5">
                    <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                      Intelligence Dashboard
                    </h1>
                    <p className="text-muted-foreground text-base">
                      Validate emails, qualify leads, and understand the human behind every address.
                    </p>
                  </div>

                  <div className="paper-card p-6">
                    <Tabs defaultValue="single" className="w-full">
                      <TabsList className="mb-5 bg-muted/60 border border-border h-9">
                        <TabsTrigger value="single" className="text-xs">
                          <Mail className="h-3.5 w-3.5 mr-1.5" />Single
                        </TabsTrigger>
                        <TabsTrigger value="bulk" className="text-xs">
                          <Upload className="h-3.5 w-3.5 mr-1.5" />Bulk CSV
                        </TabsTrigger>
                        <TabsTrigger value="ocr" className="text-xs">
                          <FileText className="h-3.5 w-3.5 mr-1.5" />Image / PDF
                        </TabsTrigger>
                      </TabsList>

                      {/* Single */}
                      <TabsContent value="single" className="space-y-4 outline-none">
                        <div className="relative flex items-center w-full">
                          <Search className="absolute left-4 h-4 w-4 text-muted-foreground pointer-events-none" />
                          <Input
                            placeholder="Enter email or domain — e.g. founder@stripe.com"
                            className="h-12 pl-11 pr-36 text-sm bg-white border-border rounded-lg focus-visible:ring-ring/40"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            onKeyDown={e => e.key === "Enter" && handleAnalyze()}
                          />
                          <Button
                            size="sm"
                            className="absolute right-2 gap-2 px-4 h-8 text-sm"
                            onClick={handleAnalyze}
                            disabled={isAnalyzing || !searchQuery.trim()}
                          >
                            {isAnalyzing ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin-slow" />
                            ) : (
                              <>Analyze <ArrowRight className="h-3.5 w-3.5" /></>
                            )}
                          </Button>
                        </div>

                        {isAnalyzing && (
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex items-center gap-2 text-xs text-muted-foreground px-1"
                          >
                            <Loader2 className="h-3.5 w-3.5 animate-spin-slow text-foreground/40" />
                            Checking MX records, SPF, DMARC and outreach signals…
                          </motion.div>
                        )}
                      </TabsContent>

                      {/* Bulk */}
                      <TabsContent value="bulk" className="outline-none pt-2">
                        <FileUpload onUpload={handleBulkUpload} acceptType="csv" />
                      </TabsContent>

                      {/* OCR */}
                      <TabsContent value="ocr" className="outline-none pt-2">
                        <FileUpload
                          onUpload={files => toast.info("OCR processing coming soon", { description: files[0]?.name })}
                          acceptType="image"
                        />
                      </TabsContent>
                    </Tabs>
                  </div>
                </div>

                {/* Right: Queue — only shown when items exist */}
                {queueItems.length > 0 && (
                  <div className="w-full md:w-64 flex-shrink-0">
                    <div className="paper-card p-4 space-y-2">
                      <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Processing Queue</h3>
                      {queueItems.map(item => (
                        <div key={item.id} className="flex items-center justify-between py-2 px-3 rounded-md bg-muted/40 border border-border gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${item.status === "Processing" ? "bg-amber-500 animate-pulse" : "bg-emerald-500"}`} />
                            <span className="text-xs text-foreground truncate" title={item.name}>{item.name}</span>
                          </div>
                          <span className="text-xs text-muted-foreground flex-shrink-0">{item.status === "Processing" ? `${item.progress}%` : "Done"}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* ── Results ── */}
              {results.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-foreground">Analysis Results</h2>
                    <button onClick={() => setResults([])} className="text-xs text-muted-foreground hover:text-foreground transition-colors">Clear</button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {results.map((res, i) => <ResultCard key={`${res.query}-${i}`} res={res} delay={i * 0.05} />)}
                  </div>
                </section>
              )}

              {/* ── Empty state ── */}
              {results.length === 0 && !user && (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm text-muted-foreground">Sign in to start analyzing emails and domains.</p>
                  <Button size="sm" className="mt-2" onClick={() => setIsAuthOpen(true)}>Sign In — It's Free</Button>
                </div>
              )}
              {results.length === 0 && user && (
                <div className="py-12 text-center">
                  <p className="text-sm text-muted-foreground">Enter an email or domain above and click Analyze.</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} onSuccess={u => setUser(u as SupabaseUser)} />
      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} onSignIn={() => setIsAuthOpen(true)} />}
    </div>
  );
}
