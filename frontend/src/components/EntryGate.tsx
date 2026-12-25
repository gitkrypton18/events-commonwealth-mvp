import React, { useState } from "react";
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { api } from "../api/client";
import { DemoUser } from "../types";

type RoleTab = "admin" | "fa" | "reviewer";

const ROLE_HINTS: Record<RoleTab, { label: string; sampleEmail: string; desc: string }> = {
  admin: {
    label: "Admin / Board",
    sampleEmail: "admin@amdavad2030.local",
    desc: "Manage all 40 Functional Areas, users, emission factors, and approvals.",
  },
  fa: {
    label: "FA / Partner",
    sampleEmail: "catering@amdavad2030.local",
    desc: "Enter activities, measurements, and evidence only for your assigned area.",
  },
  reviewer: {
    label: "Verifier",
    sampleEmail: "reviewer@amdavad2030.local",
    desc: "Review submissions, validate forecasts, and verify actuals (ISO 14064-3).",
  },
};

export default function EntryGate({
  backendOnline,
  onSignedIn,
  onOfflineExplore,
}: {
  backendOnline: boolean | null;
  onSignedIn: (user: DemoUser) => void;
  onOfflineExplore: () => void;
}) {
  const [roleTab, setRoleTab] = useState<RoleTab>("admin");
  const [email, setEmail] = useState("admin@amdavad2030.local");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);

  const switchRole = (tab: RoleTab) => {
    setRoleTab(tab);
    setEmail(ROLE_HINTS[tab].sampleEmail);
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.login(email.trim(), password);
      onSignedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ew-grid flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px]">
        <div className="bg-white rounded-2xl border border-[#DCE9E0] shadow-[0_12px_40px_rgba(15,61,46,0.08)] overflow-hidden">
          {/* Calm CCTS-style brand top stripe */}
          <div className="h-1.5 bg-gradient-to-r from-[#22A652] via-[#178846] to-[#0F3D2E]" />

          <div className="p-7 sm:p-8 space-y-5">
            <div className="space-y-2">
              <img
                src="/images/ew-logo-transparent.webp"
                alt="EnviroWealth"
                className="h-9 w-auto object-contain object-left"
              />
              <div>
                <h1 className="font-heading text-[22px] font-bold tracking-tight text-[#0F3D2E] leading-snug">
                  Sign in to Amdavad 2030
                </h1>
                <p className="text-[13px] text-[#526B63] mt-1">
                  Event sustainability, Scope 1–3 carbon ledger, and audit vault in one clean workspace.
                </p>
              </div>
            </div>

            {/* Clean 3-tab role selector modeled on CCTS-VERSION-2.0 */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0]">
              {(["admin", "fa", "reviewer"] as RoleTab[]).map((tab) => {
                const active = roleTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => switchRole(tab)}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all ${
                      active
                        ? "bg-white text-[#0F3D2E] shadow-sm border border-[#DCE9E0]/70"
                        : "text-[#526B63] hover:text-[#0F3D2E]"
                    }`}
                  >
                    {ROLE_HINTS[tab].label}
                  </button>
                );
              })}
            </div>

            <p className="text-[11.5px] text-[#526B63] -mt-2">
              {ROLE_HINTS[roleTab].desc}
            </p>

            <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
              <div className="space-y-1">
                <label htmlFor="entry-email" className="block text-xs font-semibold text-[#102A2A]">
                  Work email
                </label>
                <input
                  id="entry-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@amdavad2030.local"
                  className="w-full h-11 rounded-xl border border-[#DCE9E0] bg-white px-3.5 text-sm text-[#102A2A] focus:outline-none focus:border-[#22A652] focus:ring-2 focus:ring-[#22A652]/15"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="entry-pw" className="block text-xs font-semibold text-[#102A2A]">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="entry-pw"
                    type={showPw ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-11 rounded-xl border border-[#DCE9E0] bg-white pl-3.5 pr-11 text-sm text-[#102A2A] focus:outline-none focus:border-[#22A652] focus:ring-2 focus:ring-[#22A652]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#526B63] hover:text-[#0F3D2E]"
                    aria-label={showPw ? "Hide password" : "Show password"}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || backendOnline === false}
                className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                {loading ? "Signing in..." : "Sign in"}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            {/* Subtle secondary info */}
            <div className="pt-3 border-t border-[#DCE9E0] space-y-2 text-center text-[11.5px] text-[#526B63]">
              <button
                type="button"
                onClick={() => setShowAccounts((p) => !p)}
                className="font-semibold text-[#22A652] hover:text-[#0F3D2E]"
              >
                {showAccounts ? "Hide account emails" : "Need a login ID? View registered emails"}
              </button>
              {showAccounts && (
                <div className="text-left p-3 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] space-y-1 text-[11px]">
                  <div><strong className="text-[#0F3D2E]">Admin:</strong> admin@amdavad2030.local</div>
                  <div><strong className="text-[#0F3D2E]">Reviewer:</strong> reviewer@amdavad2030.local</div>
                  <div><strong className="text-[#0F3D2E]">Leadership:</strong> leadership@amdavad2030.local</div>
                  <div><strong className="text-[#0F3D2E]">FA Owners:</strong> office / catering / accommodation / venue / transport @amdavad2030.local</div>
                  <div><strong className="text-[#0F3D2E]">Multi-Service Partner:</strong> partner@amdavad2030.local</div>
                  <div className="pt-1 text-[#526B63]">Passwords are listed in <code>Amdavad_2030_Demo_Logins.xlsx</code> in the repo root.</div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1 text-[10.5px]">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${backendOnline ? "bg-[#22A652]" : backendOnline === false ? "bg-rose-500" : "bg-amber-400"}`} />
                  {backendOnline ? "Backend online (SQLite)" : backendOnline === false ? "Backend offline" : "Checking server..."}
                </span>
                <button
                  type="button"
                  onClick={onOfflineExplore}
                  className="text-[#526B63] hover:text-[#0F3D2E] underline"
                >
                  Open offline preview
                </button>
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-[#526B63] mt-4 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#22A652]" />
          Argon2 authentication · Role-scoped access · Append-only audit log
        </p>
      </div>
    </div>
  );
}
