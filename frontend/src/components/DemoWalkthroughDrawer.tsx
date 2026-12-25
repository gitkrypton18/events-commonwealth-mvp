import React, { useState } from "react";
import { CheckCircle2, Circle, Compass, Play, X } from "lucide-react";

type ToolKey = "overview" | "tool1" | "tool2" | "tool3" | "tool4" | "tool5";

const STEPS: Array<{
  num: number;
  title: string;
  time: string;
  target: ToolKey;
  detail: string;
}> = [
  {
    num: 1,
    title: "Event setup",
    time: "1 min",
    target: "tool1",
    detail: "Show 40 FA master register, 20 mapped workspaces, and separate 29 IOC carbon categories.",
  },
  {
    num: 2,
    title: "Multi-login isolation",
    time: "1 min",
    target: "tool1",
    detail: "Switch Admin → Office Admin → Catering. Show strictly distinct records and shared commute template.",
  },
  {
    num: 3,
    title: "Activity plan & boundaries",
    time: "1.5 min",
    target: "tool1",
    detail: "Office: full DG, partial 40% shared meter, excluded tenant. Catering: 5 separate streams (465.0 kg).",
  },
  {
    num: 4,
    title: "Initial & reference plan",
    time: "1 min",
    target: "tool2",
    detail: "Inspect synthetic factors, Scope 1/2/3 rollup, DQ vs Glasgow 2026, and freeze Reference baseline.",
  },
  {
    num: 5,
    title: "Reduction & onboarding",
    time: "1 min",
    target: "tool3",
    detail: "Walk 3-way 4.650 t / 4.235 t / 4.335 t comparison, abatement levers, and ISO 20400 bid code gate (Tool 4).",
  },
  {
    num: 6,
    title: "Actuals & evidence",
    time: "1.5 min",
    target: "tool4",
    detail: "Enter fuel log, meter reading or survey actual; submit evidence and review in Tool 5 inbox.",
  },
  {
    num: 7,
    title: "Command centre & audit",
    time: "1 min",
    target: "tool5",
    detail: "Compare Reference / Revised / Actual, inspect segregated Offset Registry (422 Green Credit guard), export SHA-256 draft.",
  },
];

export default function DemoWalkthroughDrawer({
  onJump,
  onClose,
}: {
  onJump: (tool: ToolKey) => void;
  onClose: () => void;
}) {
  const [done, setDone] = useState<number[]>([]);

  const toggle = (n: number) =>
    setDone((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0F3D2E]/30 backdrop-blur-[1px]">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-[#DCE9E0] flex flex-col">
        <div className="p-4 border-b border-[#DCE9E0] flex items-center justify-between bg-[#F8FBF6]">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#22A652]" />
            <div>
              <h2 className="font-heading text-sm font-bold text-[#0F3D2E]">
                AMC Demo Walkthrough (7–10 min)
              </h2>
              <p className="text-[10px] text-[#526B63]">
                Prototype Architecture Proposal p. 16 · {done.length}/7 steps completed
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white text-[#526B63] hover:text-[#0F3D2E]"
            aria-label="Close walkthrough"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5 overflow-y-auto flex-1 text-xs">
          {STEPS.map((s) => {
            const isDone = done.includes(s.num);
            return (
              <div
                key={s.num}
                className={`p-3 rounded-xl border transition-colors ${
                  isDone ? "bg-[#D9F0DC]/30 border-[#22A652]/40" : "bg-[#F8FBF6]/60 border-[#DCE9E0]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    onClick={() => toggle(s.num)}
                    className="flex items-start gap-2 text-left flex-1"
                  >
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22A652] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#526B63]/60 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-heading font-bold text-[#0F3D2E]">
                        {s.num}. {s.title}
                      </div>
                      <div className="text-[11px] text-[#526B63] mt-0.5">{s.detail}</div>
                    </div>
                  </button>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#DCE9E0] text-[#526B63]">
                      {s.time}
                    </span>
                    <button
                      onClick={() => {
                        onJump(s.target);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#22A652] hover:text-[#0F3D2E]"
                    >
                      <Play className="w-3 h-3" /> Open
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-[#DCE9E0] bg-[#F8FBF6] text-[10px] text-[#526B63]">
          <strong>Synthetic Demo Notice:</strong> Never imply a live Games inventory or public carbon-neutrality certificate during the walkthrough.
        </div>
      </div>
    </div>
  );
}
