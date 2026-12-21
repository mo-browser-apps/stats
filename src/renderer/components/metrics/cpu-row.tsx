import { useEffect, useState } from "react";
import { Cpu } from "lucide-react";

import { MeterTooltip, MetricRowHeader, ValueUnit, VALUE_COLOR_BY_STATE } from "@/components/metrics/metric-row-header";
import { CpuGraph, type CpuSample } from "@/components/metrics/cpu-graph";
import type { MetricsSnapshot } from "@/gen/metrics";
import { MetricStatus } from "@/gen/metrics";
import { isLive, usageState } from "@/domain/metric-view";
import { HISTORY_CAPACITY, pushSample } from "@/domain/sample-history";
import { formatPercentParts, UNAVAILABLE_TEXT } from "@/lib/format";

export function CpuRow({ snapshot }: { snapshot: MetricsSnapshot | null }) {
  const [history, setHistory] = useState<CpuSample[]>([]);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const cpu = snapshot?.cpu;

  useEffect(() => {
    if (!cpu) return;
    // A non-finite value must enter history as a gap, not a sample: it would
    // turn the axis max NaN and blank every path until it ages out.
    const sample =
      cpu.status === MetricStatus.METRIC_STATUS_OK && Number.isFinite(cpu.usagePercent)
        ? cpu.usagePercent
        : null;
    setHistory((prev) => pushSample(prev, sample));
  }, [snapshot, cpu]);

  const state = cpu ? usageState(cpu.status, cpu.usagePercent) : "pending";
  const live = isLive(state);

  const scrubbed = scrubIndex !== null ? (history[scrubIndex] ?? null) : null;
  // While scrubbing, show the hovered second as-is ("--" over a gap) rather
  // than falling back to the live value.
  const shown = scrubIndex !== null ? scrubbed : live && cpu ? cpu.usagePercent : null;
  const value = shown != null ? formatPercentParts(shown) : undefined;
  // History index -> viewBox slot center, as a percent for the tooltip x.
  const scrubPercent =
    scrubIndex !== null ? ((HISTORY_CAPACITY - history.length + scrubIndex + 0.5) / HISTORY_CAPACITY) * 100 : null;

  return (
    <div className="flex flex-col gap-2">
      <MetricRowHeader icon={Cpu} label="CPU">
        <ValueUnit
          value={value?.value ?? (scrubIndex === null && state === "unavailable" ? UNAVAILABLE_TEXT : "--")}
          unit={value?.unit}
          valueClassName={scrubIndex !== null ? undefined : VALUE_COLOR_BY_STATE[state]}
        />
      </MetricRowHeader>
      <div className="relative h-20 w-full">
        <CpuGraph history={history} scrubIndex={scrubIndex} state={state} onScrub={setScrubIndex} />
        {scrubbed != null && scrubPercent !== null ? (
          <MeterTooltip leftPercent={scrubPercent} className="-top-1">
            {formatPercentParts(scrubbed).value}%
          </MeterTooltip>
        ) : null}
      </div>
    </div>
  );
}
