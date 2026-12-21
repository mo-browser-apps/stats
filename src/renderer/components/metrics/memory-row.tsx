import { MemoryStick } from "lucide-react";

import { MetricRowHeader, ValueUnit, VALUE_COLOR_BY_STATE } from "@/components/metrics/metric-row-header";
import { SegmentedMeter, type MeterSegment } from "@/components/metrics/segmented-meter";
import { MemoryPressure, type MetricsSnapshot } from "@/gen/metrics";
import { displayText, isLive, pressureState, type MetricState } from "@/domain/metric-view";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

type Memory = NonNullable<MetricsSnapshot["memory"]>;

const GIB = 1024 ** 3;

const PRESSURE_STATUS: Partial<Record<MemoryPressure, { label: string; hint: string }>> = {
  [MemoryPressure.MEMORY_PRESSURE_NORMAL]: {
    label: "Pressure normal",
    hint: "macOS has enough memory for your apps.",
  },
  [MemoryPressure.MEMORY_PRESSURE_WARNING]: {
    label: "Pressure high",
    hint: "macOS is compressing memory and moving some to disk, so apps may slow down. Quitting apps you don't use frees memory.",
  },
  [MemoryPressure.MEMORY_PRESSURE_CRITICAL]: {
    label: "Pressure critical",
    hint: "Your Mac is almost out of memory and will slow down. Quit apps to free memory.",
  },
};

const SWAP_HINT =
  "Memory macOS moved to disk when RAM filled up. It stays until restart and is only a concern if it keeps growing while memory is low.";

const PRESSURE_DOT_BY_STATE: Record<MetricState, string> = {
  ok: "bg-success",
  elevated: "bg-warning",
  critical: "bg-destructive",
  pending: "bg-muted-foreground/30",
  unavailable: "bg-muted-foreground/30",
};

/** Used parts solid, reclaimable cache faint, free left as bare track. */
function buildSegments(memory: Memory): MeterSegment[] {
  const accounted = memory.appBytes + memory.wiredBytes + memory.compressedBytes + memory.cachedBytes;
  return [
    { key: "app", label: "App", fillClass: "bg-mem-app", bytes: memory.appBytes },
    { key: "wired", label: "Wired", fillClass: "bg-mem-wired", bytes: memory.wiredBytes },
    { key: "compressed", label: "Compressed", fillClass: "bg-mem-compressed", bytes: memory.compressedBytes },
    { key: "cached", label: "Cache", fillClass: "bg-mem-cached/40", bytes: memory.cachedBytes },
    { key: "free", label: "Free", fillClass: "bg-transparent", bytes: Math.max(0, memory.totalBytes - accounted) },
  ];
}

function ariaLabel(segments: MeterSegment[], totalBytes: number): string {
  const parts = segments.map((segment) => `${segment.label} ${formatBytes(segment.bytes)}`);
  return `Memory of ${formatBytes(totalBytes)}: ${parts.join(", ")}`;
}

export function MemoryRow({ snapshot }: { snapshot: MetricsSnapshot | null }) {
  const memory = snapshot?.memory;
  const state = memory ? pressureState(memory.status, memory.pressure) : "pending";
  const live = isLive(state);

  return (
    <div className="flex flex-col gap-2">
      <MetricRowHeader icon={MemoryStick} label="Memory">
        <ValueUnit
          value={displayText(state, memory ? (memory.usedBytes / GIB).toFixed(1) : "")}
          unit={live && memory ? `/ ${Math.round(memory.totalBytes / GIB)} GB` : undefined}
          valueClassName={VALUE_COLOR_BY_STATE[state]}
        />
      </MetricRowHeader>
      {memory && live ? (
        <MemoryDetails memory={memory} state={state} />
      ) : (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <div className="h-1.5 w-full" />
          <div className="text-[10px]">&nbsp;</div>
        </div>
      )}
    </div>
  );
}

function MemoryDetails({ memory, state }: { memory: Memory; state: MetricState }) {
  const segments = buildSegments(memory);
  const status = PRESSURE_STATUS[memory.pressure];
  return (
    <>
      <SegmentedMeter segments={segments} totalBytes={memory.totalBytes} ariaLabel={ariaLabel(segments, memory.totalBytes)} />
      <div className="flex items-center justify-between text-[10px] text-muted-foreground/85">
        {status ? (
          <span
            className={cn("flex cursor-default items-center gap-1.5", state !== "ok" && VALUE_COLOR_BY_STATE[state])}
            title={status.hint}
          >
            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PRESSURE_DOT_BY_STATE[state])} aria-hidden="true" />
            {status.label}
          </span>
        ) : (
          <span />
        )}
        <span className="cursor-default" title={SWAP_HINT}>Swap {formatBytes(memory.swapUsedBytes)}</span>
      </div>
    </>
  );
}
