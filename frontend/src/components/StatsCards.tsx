import React from "react";
import { CheckCircle2, AlertTriangle, Clock, Phone } from "lucide-react";
import type { RecordStats } from "../types";

interface StatsCardsProps {
  stats: RecordStats;
  activeStatus: string;
  onSelectStatus: (status: string) => void;
}

export const StatsCards: React.FC<StatsCardsProps> = ({ stats, activeStatus, onSelectStatus }) => {
  const cards = [
    {
      key: "all",
      label: "Total USA Numbers",
      value: stats.total,
      icon: Phone,
      color: "text-indigo-400",
      ring: "border-indigo-500/40 bg-indigo-500/10",
    },
    {
      key: "completed",
      label: "Verified & Completed",
      value: stats.completed,
      icon: CheckCircle2,
      color: "text-emerald-400",
      ring: "border-emerald-500/40 bg-emerald-500/10",
    },
    {
      key: "failed",
      label: "Failed",
      value: stats.failed,
      icon: AlertTriangle,
      color: "text-rose-400",
      ring: "border-rose-500/40 bg-rose-500/10",
    },
    {
      key: "pending",
      label: "Pending Provisioning",
      value: stats.pending + stats.provisioning,
      icon: Clock,
      color: "text-amber-400",
      ring: "border-amber-500/40 bg-amber-500/10",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        const selected = activeStatus === card.key;
        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onSelectStatus(card.key)}
            className={`text-left rounded-xl border p-4 transition ${
              selected
                ? `${card.ring} ring-1 ring-inset ring-white/15`
                : "border-slate-800 bg-slate-900/80 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">{card.label}</span>
              <Icon className={`w-4 h-4 ${card.color}`} />
            </div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">{card.value}</div>
          </button>
        );
      })}
    </div>
  );
};
