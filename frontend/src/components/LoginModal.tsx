import React, { useState } from "react";
import { Lock, LogIn, X } from "lucide-react";
import { api } from "../api/client";
import { DemoUser } from "../types";

export default function LoginModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (user: DemoUser) => void;
}) {
  const [email, setEmail] = useState("admin@amdavad2030.local");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.login(email, password);
      onSuccess(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#0F3D2E]/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#DCE9E0] shadow-ew-lg max-w-md w-full p-6 space-y-4"
      >
        <div className="flex items-start justify-between">
          <div>
            <img src="/images/ew-logo-transparent.webp" alt="EnviroWealth" className="h-8 mb-2" />
            <h2 className="font-heading text-lg font-bold text-[#0F3D2E] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#22A652]" /> Backend Sign In (Argon2)
            </h2>
            <p className="text-xs text-[#526B63] mt-0.5">
              Use credentials from <strong>Amdavad_2030_Demo_Logins.xlsx</strong> in the repo root.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#526B63] hover:text-[#102A2A]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-semibold text-[#102A2A]">Login ID (Email)</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-[#102A2A]">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password from Excel sheet"
              className="w-full rounded-lg border border-[#DCE9E0] px-3 py-2"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#175742] text-white text-xs font-semibold disabled:opacity-50"
        >
          <LogIn className="w-4 h-4" />
          {loading ? "Signing in..." : "Sign In to Live Backend"}
        </button>
      </form>
    </div>
  );
}
