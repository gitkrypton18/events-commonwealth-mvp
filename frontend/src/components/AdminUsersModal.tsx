import React, { useEffect, useState } from "react";
import { KeyRound, Plus, UserCheck, UserX, Users, X } from "lucide-react";
import { AdminUserRow, api } from "../api/client";

export default function AdminUsersModal({ onClose }: { onClose: () => void }) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  // New user form
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("Functional Area Officer");
  const [role, setRole] = useState("fa_owner");
  const [faInput, setFaInput] = useState("25");
  const [password, setPassword] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.listAdminUsers();
      setUsers(res.users);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    const faNos =
      role === "fa_owner" || role === "partner_multi" || role === "data_entry"
        ? faInput
            .split(",")
            .map((s) => parseInt(s.trim(), 10))
            .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 40)
        : [];
    try {
      await api.createAdminUser({
        email: email.trim(),
        name: name.trim(),
        designation: designation.trim(),
        role,
        assignedFaNos: faNos,
        password,
      });
      setMsg(`Created user ${email.trim()} (Argon2 hashed in SQLite).`);
      setEmail("");
      setName("");
      setPassword("");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create user");
    }
  };

  const handleToggle = async (u: AdminUserRow) => {
    setErr("");
    setMsg("");
    try {
      await api.toggleUserActive(u.id, !u.isActive);
      setMsg(`${u.email} is now ${!u.isActive ? "Active" : "Deactivated"}.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Update failed");
    }
  };

  const handleResetPw = async (u: AdminUserRow) => {
    const np = window.prompt(`Enter new password (min 8 chars) for ${u.email}:`);
    if (!np) return;
    setErr("");
    setMsg("");
    try {
      await api.resetUserPassword(u.id, np);
      setMsg(`Password reset for ${u.email}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Reset failed");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F3D2E]/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#DCE9E0] shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-[#DCE9E0] bg-[#F8FBF6] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#22A652]" />
            <div>
              <h2 className="font-heading text-base font-bold text-[#0F3D2E]">
                User &amp; Authority Management (SQLite · Argon2)
              </h2>
              <p className="text-[11px] text-[#526B63]">
                Create real staff/supplier accounts, assign FA access scopes, reset passwords, or deactivate logins.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white text-[#526B63]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {(err || msg) && (
            <div
              className={`p-2.5 rounded-lg border font-semibold ${
                err ? "bg-rose-50 border-rose-200 text-rose-800" : "bg-[#D9F0DC]/50 border-[#22A652]/30 text-[#0F3D2E]"
              }`}
            >
              {err || msg}
            </div>
          )}

          {/* Create User Form */}
          <form onSubmit={handleCreate} className="p-4 rounded-xl bg-[#F8FBF6] border border-[#DCE9E0] grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-3 font-heading text-xs font-bold text-[#0F3D2E]">
              Create New Account
            </div>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (e.g. lead@amdavad2030.org)" className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-2" />
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-2" />
            <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-2" />
            <input value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Designation" className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-2" />
            <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-2">
              <option value="fa_owner">FA Data Owner (Approver)</option>
              <option value="data_entry">Data Entry / Supplier (Tool 2 Only)</option>
              <option value="partner_multi">Delivery Partner (Multi-FA)</option>
              <option value="tech_reviewer">Technical Reviewer (Optional Step)</option>
              <option value="reviewer">External ISO 14064-3 Verifier</option>
              <option value="leadership">Leadership (Read-Only)</option>
              <option value="admin">Sustainability Admin</option>
            </select>
            <div className="flex gap-2">
              {(role === "fa_owner" || role === "partner_multi" || role === "data_entry") && (
                <input value={faInput} onChange={(e) => setFaInput(e.target.value)} placeholder="FA # (e.g. 8,11,22)" className="flex-1 rounded-lg border border-[#DCE9E0] bg-white px-2.5 py-2" />
              )}
              <button type="submit" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#22A652] hover:bg-[#1E9448] text-white font-semibold whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" /> Add User
              </button>
            </div>
          </form>

          {/* User Table */}
          <div className="overflow-x-auto rounded-xl border border-[#DCE9E0]">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FBF6] border-b border-[#DCE9E0] text-left text-[#526B63]">
                <tr>
                  <th className="py-2 px-3">User / Designation</th>
                  <th className="py-2 px-3">Email</th>
                  <th className="py-2 px-3">Role / Scope</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9E0]/60">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-[#526B63]">Loading users...</td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className={!u.isActive ? "opacity-60 bg-slate-50" : ""}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#102A2A]">{u.name}</div>
                        <div className="text-[10px] text-[#526B63]">{u.designation}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[#0F3D2E] font-medium">{u.email}</td>
                      <td className="py-2.5 px-3">
                        <div>{u.roleLabel}</div>
                        <div className="text-[10px] text-[#526B63]">
                          {u.assignedFaNos.length ? `FA ${u.assignedFaNos.join(", ")}` : "All 40 FAs"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${u.isActive ? "bg-[#D9F0DC] text-[#0F3D2E]" : "bg-rose-100 text-rose-800"}`}>
                          {u.isActive ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                        <button onClick={() => void handleResetPw(u)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F3D2E] hover:text-[#22A652]">
                          <KeyRound className="w-3 h-3" /> Reset PW
                        </button>
                        <button onClick={() => void handleToggle(u)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#526B63] hover:text-rose-700">
                          {u.isActive ? <><UserX className="w-3 h-3" /> Disable</> : <><UserCheck className="w-3 h-3" /> Enable</>}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
