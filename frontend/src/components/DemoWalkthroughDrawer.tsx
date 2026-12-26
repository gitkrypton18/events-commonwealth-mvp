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
    title: "Plan an Activity",
    time: "1 min",
    target: "tool1",
    detail: "Add a plain-English activity (no carbon codes needed). Answer the 2 Yes/No screening questions right inside the card.",
  },
  {
    num: 2,
    title: "Assign Bill Entry & Auto-Login",
    time: "1 min",
    target: "tool1",
    detail: "Add your equipment, fuel/power stream, and enter a coordinator or vendor email. Copy the auto-generated scoped password.",
  },
  {
    num: 3,
    title: "Enter Bill & Upload Proof",
    time: "1 min",
    target: "tool2",
    detail: "Sign in as the vendor (or use Quick Data Entry): enter reading, attach the bill PDF/photo, and click Submit.",
  },
  {
    num: 4,
    title: "Department Head Locks Approval",
    time: "30 sec",
    target: "tool1",
    detail: "The FA Owner reviews the bill and clicks 'FA Approve & Lock'. Self-approval is blocked and approved records lock against edits.",
  },
  {
    num: 5,
    title: "Model Cuts & Buy Smart",
    time: "1 min",
    target: "tool3",
    detail: "Move the sliders in Cut Emissions to see live projected savings, and check Suppliers for sustainable tender scoring.",
  },
  {
    num: 6,
    title: "External Verification & PDF Report",
    time: "1 min",
    target: "tool5",
    detail: "External verifiers only see locked, approved records (never drafts). Click Verify, then download your SHA-256 PDF or CSV report.",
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
                Quick Operating Guide (6 Steps)
              </h2>
              <p className="text-[10px] text-[#526B63]">
                Plain-English flow from first activity to verified PDF · {done.length}/6 checked
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white text-[#526B63] hover:text-[#0F3D2E]"
            aria-label="Close guide"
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
          <strong>Tip:</strong> Switch to <strong>Advanced / Full</strong> in the bottom-left sidebar anytime to view the 553-row Excel register, GHG codes, CSV dry-run, and Chapter 9 accounting options.
        </div>
      </div>
    </div>
  );
}
