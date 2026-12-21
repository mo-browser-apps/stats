import { FieldStatus, type ProcessRow, type ProcessSnapshot } from "@/gen/process_explorer";
import { UNAVAILABLE_TEXT, formatBytes, formatCpuPercent } from "@/lib/format";

/**
 * Pure presentation logic for the process explorer list: turns a raw
 * {@link ProcessSnapshot} into ranked, searchable, app-grouped display rows.
 *
 * Privacy: command-line arguments are used only as a local in-memory search
 * haystack; they are never emitted into display fields, logged, or persisted.
 */

/** The metrics the list can rank by. */
export type SortMode = "cpu" | "memory";

/**
 * The snapshot's deduplicated icon table: content key -> base64 PNG. Rows
 * carry only an `app.iconKey`; {@link rowIcon} resolves it through this table.
 */
export type IconTable = { [key: string]: string };

/**
 * A detail-view selection: an app group (by key) or one specific process
 * (drilled into from a member list or a member-matched search result).
 */
export type DetailSelection =
  | { kind: "group"; key: string }
  | { kind: "process"; pid: number; startedAtUnixMs?: number };

/**
 * Display state of a metric value: `ok` has a value, `pending` is not yet
 * computed (show `--`), `unavailable` was tried and could not be read.
 */
export type ProcessMetricState = "ok" | "pending" | "unavailable";

/**
 * One display row in the list. A group collapses an app's processes by owning
 * `.app` bundle path, and every macOS-owned process into one System group;
 * other processes stay singleton rows so unrelated CLIs are not merged.
 */
export interface ProcessGroup {
  /** Stable key for React lists and selection. */
  key: string;
  /** "System", the owning `.app` bundle's name for an app, else the representative's name. */
  name: string;
  /** Representative PID (the lowest-PID member - the app's main process). */
  pid: number;
  /** Base64 PNG app icon when available; absent -> fallback icon. */
  iconPngBase64?: string;
  /** Number of processes in the group (>= 1). */
  memberCount: number;
  /** Extra members beyond the representative, shown as a "+N" badge when > 0. */
  childCount: number;
  metricState: ProcessMetricState;
  /** Formatted active-metric value; set only when metricState is ok. */
  metricText?: string;
  /** Numeric active-metric magnitude used for ranking (0 when not ok). */
  sortValue: number;
  /**
   * Detail target for opening this row. Group rows target the group; searched
   * member rows target the matched process so the visible name matches the
   * opened detail.
   */
  openSelection: DetailSelection;
  /**
   * True when macOS marks any member app Not Responding. In practice only an
   * app's main process carries the window-server flag, so this is the app
   * hanging, not a helper.
   */
  notResponding: boolean;
  /**
   * The member rows with the representative first, so the detail view can show
   * identity, command line, hierarchy, and per-member totals without
   * re-deriving them.
   */
  members: ProcessRow[];
}

/**
 * Maximum number of ranked rows shown at once: past the top consumers the list
 * is a long tail of idle processes. Any process stays reachable via search,
 * which filters the full snapshot before this cap is applied.
 */
export const DISPLAY_LIMIT = 50;

/** Reads a string field only when it is explicitly OK and non-empty. */
export function okString(value: { status: FieldStatus; value: string } | undefined): string | undefined {
  if (value && value.status === FieldStatus.FIELD_STATUS_OK && value.value.length > 0) {
    return value.value;
  }
  return undefined;
}

/**
 * Resolves a row's display icon from the snapshot's {@link IconTable} by the
 * row's `app.iconKey`; undefined (-> fallback glyph) when the row has no icon
 * or the key is not in the table.
 */
export function rowIcon(row: ProcessRow, icons: IconTable): string | undefined {
  const key = row.statics?.app?.iconKey;
  if (key === undefined || key.length === 0) {
    return undefined;
  }
  const bytes = icons[key];
  return bytes !== undefined && bytes.length > 0 ? bytes : undefined;
}

/**
 * Best display name for a row: localized app name, then executable name, then
 * command name, falling back to the PID so a row is never blank.
 */
export function rowDisplayName(row: ProcessRow): string {
  return (
    okString(row.statics?.app?.localizedName) ??
    okString(row.statics?.executableName) ??
    okString(row.statics?.commandName) ??
    `PID ${row.identity?.pid ?? 0}`
  );
}

/**
 * A row's metric reading. `value` is set only when the metric is OK;
 * otherwise `pending` distinguishes "not computed yet" from "unavailable".
 */
export interface MetricCell {
  value?: number;
  pending: boolean;
}

/** Whether a field status is the proto default UNKNOWN ("not yet determined"). */
export function isPending(status: FieldStatus): boolean {
  return status === FieldStatus.FIELD_STATUS_UNKNOWN;
}

/** Per-process CPU percent with pending/unavailable distinction. */
export function rowCpu(row: ProcessRow): MetricCell {
  const cpu = row.cpu;
  if (cpu && cpu.status === FieldStatus.FIELD_STATUS_OK && Number.isFinite(cpu.usagePercent)) {
    return { value: cpu.usagePercent, pending: false };
  }
  return { pending: cpu === undefined || isPending(cpu.status) };
}

/**
 * Per-process memory in bytes: physical footprint when OK, else the resident
 * fallback. Pending while either source is still UNKNOWN - the cell reads
 * "unavailable" only once both are definitively not coming.
 */
export function rowMemory(row: ProcessRow): MetricCell {
  const footprint = row.memory?.physicalFootprintBytes;
  if (footprint && footprint.status === FieldStatus.FIELD_STATUS_OK) {
    return { value: footprint.value, pending: false };
  }
  const resident = row.memory?.residentBytes;
  if (resident && resident.status === FieldStatus.FIELD_STATUS_OK) {
    return { value: resident.value, pending: false };
  }
  return {
    pending:
      footprint === undefined ||
      isPending(footprint.status) ||
      resident === undefined ||
      isPending(resident.status),
  };
}

/** The active-metric reading for one row under the current sort. */
export function rowMetric(row: ProcessRow, sort: SortMode): MetricCell {
  return sort === "cpu" ? rowCpu(row) : rowMemory(row);
}

/**
 * True when macOS currently marks this row's app "Not Responding" (the same
 * state behind the beachball and the system Force Quit dialog). Only a
 * successful read of a real flag counts: rows without the field (daemons,
 * helpers) or with an unavailable/unsupported read render no state at all.
 */
export function rowNotResponding(row: ProcessRow): boolean {
  const responsiveness = row.responsiveness;
  return (
    responsiveness !== undefined &&
    responsiveness.status === FieldStatus.FIELD_STATUS_OK &&
    responsiveness.unresponsive
  );
}

/** Maps a {@link MetricCell} to its display state. */
export function cellState(cell: MetricCell): ProcessMetricState {
  return cell.value !== undefined ? "ok" : cell.pending ? "pending" : "unavailable";
}

/** Display text for a metric value under the ok/pending/unavailable rule. */
export function metricValueText(state: ProcessMetricState, text: string | undefined): string {
  if (state === "ok") {
    return text ?? UNAVAILABLE_TEXT;
  }
  return state === "pending" ? "--" : UNAVAILABLE_TEXT;
}

/** PID of a row, or 0 when the identity is missing. */
export function rowPid(row: ProcessRow): number {
  return row.identity?.pid ?? 0;
}

/** Start time (Unix ms) of a row, or undefined when not reliably known. */
export function rowStartedAt(row: ProcessRow): number | undefined {
  return row.identity?.startedAtStatus === FieldStatus.FIELD_STATUS_OK
    ? row.identity.startedAtUnixMs
    : undefined;
}

/** Stable singleton key for one process row, independent of app grouping. */
export function rowIdentityKey(row: ProcessRow): string {
  return `pid:${rowPid(row)}:${rowStartedAt(row) ?? "unknown"}`;
}

/** Key of the one group holding every macOS-owned process. */
export const SYSTEM_GROUP_KEY = "system";

/** SIP-protected locations that only macOS itself installs into. */
const SYSTEM_PATH_PREFIXES = ["/System/", "/Library/Apple/", "/usr/libexec/", "/usr/sbin/", "/usr/bin/", "/sbin/", "/bin/"];

function isSystemPath(path: string): boolean {
  return SYSTEM_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

/**
 * Builds the group-key reader for one snapshot. An owning `.app` path groups an
 * app's processes, unless the bundle is a macOS-owned agent with no Dock app
 * (WiFiAgent, ControlCenter, ...): those, macOS daemons, and rows with no
 * readable path join the System group. Any other process stays its own
 * singleton row. The list shows every running process; nothing is hidden.
 */
function groupKeyReader(rows: ProcessRow[]): (row: ProcessRow) => string {
  const dockBundles = new Set<string>();
  for (const row of rows) {
    const bundlePath = okString(row.statics?.app?.bundle?.path);
    if (bundlePath && row.statics?.app?.dockApp) dockBundles.add(bundlePath);
  }
  return (row) => {
    const bundlePath = okString(row.statics?.app?.bundle?.path);
    if (bundlePath) {
      return isSystemPath(bundlePath) && !dockBundles.has(bundlePath) ? SYSTEM_GROUP_KEY : `app:${bundlePath}`;
    }
    const path = okString(row.statics?.executablePath);
    return path === undefined || isSystemPath(path) ? SYSTEM_GROUP_KEY : rowIdentityKey(row);
  };
}

/**
 * Lowercased search haystack for one process member. App/group identity lives
 * in {@link groupHaystack} so searching an app name returns the app group, not
 * every helper individually. In-memory matching only; the sensitive argument
 * text never leaves this module.
 */
function rowHaystack(row: ProcessRow): string {
  const parts: string[] = [rowDisplayName(row), String(rowPid(row))];
  const path = okString(row.statics?.executablePath);
  if (path) parts.push(path);
  const bundle = okString(row.statics?.app?.bundleIdentifier);
  if (bundle) parts.push(bundle);
  const command = okString(row.statics?.commandName);
  if (command) parts.push(command);
  const commandLine = row.statics?.commandLine;
  if (commandLine && commandLine.status === FieldStatus.FIELD_STATUS_OK) {
    parts.push(commandLine.arguments.join(" "));
  }
  return parts.join(" ").toLowerCase();
}

/**
 * Lowercased search haystack for the grouped app identity. It intentionally
 * excludes member argv so a helper-specific query opens that helper, while an
 * app identity query keeps the app-bundle group whole.
 */
function groupHaystack(group: ProcessGroup): string {
  const representative = group.members[0];
  const app = representative.statics?.app;
  const parts: string[] = [group.name, String(group.pid)];
  const bundle = okString(app?.bundleIdentifier);
  if (bundle) parts.push(bundle);
  const localizedName = okString(app?.localizedName);
  if (localizedName) parts.push(localizedName);
  const bundleName = okString(app?.bundle?.name);
  if (bundleName) parts.push(bundleName);
  const bundlePath = okString(app?.bundle?.path);
  if (bundlePath) parts.push(bundlePath);
  return parts.join(" ").toLowerCase();
}

/**
 * Accumulator while folding member rows into one group: the summed sort metric,
 * the metric-availability flags, and the members. Display identity is derived
 * from the members when the group is built.
 */
interface GroupAccumulator {
  key: string;
  sortValueSum: number;
  hasMetric: boolean;
  anyPending: boolean;
  anyNotResponding: boolean;
  members: ProcessRow[];
}

function createGroupAccumulator(key: string, row: ProcessRow, sort: SortMode): GroupAccumulator {
  const metric = rowMetric(row, sort);
  return {
    key,
    sortValueSum: metric.value ?? 0,
    hasMetric: metric.value !== undefined,
    anyPending: metric.pending,
    anyNotResponding: rowNotResponding(row),
    members: [row],
  };
}

function addRowToGroup(group: GroupAccumulator, row: ProcessRow, sort: SortMode): void {
  const metric = rowMetric(row, sort);
  group.sortValueSum += metric.value ?? 0;
  group.hasMetric = group.hasMetric || metric.value !== undefined;
  group.anyPending = group.anyPending || metric.pending;
  group.anyNotResponding = group.anyNotResponding || rowNotResponding(row);
  group.members.push(row);
}

function formatGroupMetric(sum: number, sort: SortMode): string {
  return sort === "cpu" ? formatCpuPercent(sum) : formatBytes(sum);
}

/** Snapshot-stable process selection for one row. */
function rowSelection(row: ProcessRow): DetailSelection {
  return { kind: "process", pid: rowPid(row), startedAtUnixMs: rowStartedAt(row) };
}

/**
 * The representative member of a group: the lowest-PID row - the app's main
 * process. This stable identity (rather than the busiest member) keeps the
 * detail header from flipping between members as live usage shifts.
 */
function representativeOf(members: ProcessRow[]): ProcessRow {
  return members.reduce((lowest, row) => (rowPid(row) < rowPid(lowest) ? row : lowest));
}

/**
 * Builds the display {@link ProcessGroup} from an accumulated group. The
 * representative is hoisted to `members[0]` so the detail header reads its
 * identity; the icon prefers the representative's, falling back to any member
 * that has one (an `.app` group shares one icon).
 */
function buildGroupRow(group: GroupAccumulator, sort: SortMode, icons: IconTable): ProcessGroup {
  const representative = representativeOf(group.members);
  const metricState: ProcessMetricState = group.hasMetric ? "ok" : group.anyPending ? "pending" : "unavailable";
  const icon =
    rowIcon(representative, icons) ??
    group.members.map((row) => rowIcon(row, icons)).find(Boolean);
  const system = group.key === SYSTEM_GROUP_KEY;
  // A multi-process group shows the owning `.app` name; a single process shows
  // its own display name.
  const appName = group.members.length > 1 ? okString(representative.statics?.app?.bundle?.name) : undefined;
  return {
    key: group.key,
    name: system ? "System" : (appName ?? rowDisplayName(representative)),
    pid: rowPid(representative),
    iconPngBase64: system ? undefined : icon,
    memberCount: group.members.length,
    childCount: group.members.length - 1,
    metricState,
    metricText: metricState === "ok" ? formatGroupMetric(group.sortValueSum, sort) : undefined,
    sortValue: group.sortValueSum,
    openSelection: { kind: "group", key: group.key },
    members: representativeFirst(group.members, representative),
    notResponding: group.anyNotResponding,
  };
}

/** Builds the app-grouped, ranked rows with no search filter applied. */
function buildGroupedRows(rows: ProcessRow[], sort: SortMode, icons: IconTable): ProcessGroup[] {
  const groups = new Map<string, GroupAccumulator>();
  const groupKeyOf = groupKeyReader(rows);
  for (const row of rows) {
    const key = groupKeyOf(row);
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, createGroupAccumulator(key, row, sort));
    } else {
      addRowToGroup(existing, row, sort);
    }
  }

  return sortGroups(
    Array.from(groups.values()).map((group) => buildGroupRow(group, sort, icons)),
  );
}

/**
 * Builds search results from already-grouped rows. App identity or
 * representative matches keep the group whole; otherwise only the matching
 * member processes are shown, as singletons. The System group has no
 * representative identity, so only its own name keeps it whole.
 */
function buildSearchGroups(
  groups: ProcessGroup[],
  sort: SortMode,
  query: string,
  icons: IconTable,
): ProcessGroup[] {
  const projected: ProcessGroup[] = [];

  for (const group of groups) {
    const representative = group.members[0];
    if (
      groupHaystack(group).includes(query) ||
      (group.key !== SYSTEM_GROUP_KEY && rowHaystack(representative).includes(query))
    ) {
      projected.push(group);
      continue;
    }

    for (const member of group.members) {
      if (rowHaystack(member).includes(query)) {
        projected.push(singleProcessGroup(member, sort, icons));
      }
    }
  }

  return sortGroups(projected);
}

/** Equal-value ordering: measured rows, then pending, then unavailable. */
const METRIC_STATE_RANK: Record<ProcessMetricState, number> = {
  ok: 0,
  pending: 1,
  unavailable: 2,
};

/**
 * Ranks by summed metric descending; rows with an equal value order by metric
 * state ({@link METRIC_STATE_RANK}), with a name tiebreak only between rows
 * that both have a real reading. A cold start (every row pending, all
 * sortValue 0) therefore keeps the snapshot's insertion order instead of
 * snapping to an alphabetical layout that reshuffles a tick later (Array.sort
 * is stable). Every branch orders consistently - a real total preorder - so
 * the result is well-defined for any mix of measured and pending rows (a
 * conditional tiebreak alone would be non-transitive through a pending row).
 */
function sortGroups(projected: ProcessGroup[]): ProcessGroup[] {
  projected.sort((left, right) => {
    if (right.sortValue !== left.sortValue) {
      return right.sortValue - left.sortValue;
    }
    const stateDelta = METRIC_STATE_RANK[left.metricState] - METRIC_STATE_RANK[right.metricState];
    if (stateDelta !== 0) {
      return stateDelta;
    }
    if (left.metricState === "ok") {
      return left.name.localeCompare(right.name);
    }
    return 0;
  });

  return projected;
}

/**
 * Projects a snapshot into ranked, grouped, searched display rows, capped at
 * {@link DISPLAY_LIMIT}. Search narrows before the cap, so a process beyond it
 * is still reachable by typing.
 */
export function projectProcessList(
  snapshot: ProcessSnapshot,
  sort: SortMode,
  query: string,
): ProcessGroup[] {
  const trimmed = query.trim().toLowerCase();
  const grouped = buildGroupedRows(snapshot.processes, sort, snapshot.icons);
  const groups = trimmed.length > 0
    ? buildSearchGroups(grouped, sort, trimmed, snapshot.icons)
    : grouped;
  return groups.slice(0, DISPLAY_LIMIT);
}

/** Raw CPU/memory readings for one graph tick; `null` draws as a gap. */
export interface MetricSample {
  cpu: number | null;
  memory: number | null;
}

function addSample(current: number | null, cell: MetricCell): number | null {
  if (cell.value === undefined) {
    return current;
  }
  return (current ?? 0) + cell.value;
}

function shouldSampleKey(keys: ReadonlySet<string> | undefined, key: string): boolean {
  return keys === undefined || keys.has(key);
}

/**
 * One member's CPU and memory reading at a single tick, carrying enough
 * identity to render the row even after the process has exited (its name and
 * icon are statics the renderer may no longer hold). `cpu`/`memory` are `null`
 * when that metric was not readable for the member at that tick.
 */
export interface MemberMetricSample {
  /** Stable member key ({@link rowIdentityKey}), for React lists and pinning. */
  key: string;
  pid: number;
  startedAtUnixMs?: number;
  /** Display name captured at the tick, so an exited member still labels. */
  name: string;
  /** Icon key captured at the tick; resolved through the live icon table. */
  iconKey?: string;
  cpu: number | null;
  memory: number | null;
}

/**
 * Per-tick member breakdowns for grouped app keys. A one-member app group is
 * still captured so a historical tick can honestly show "this app only had one
 * process then" instead of falling back to the live multi-process list. Plain
 * singleton processes keep no breakdown because the detail already is the row.
 */
function sampleMemberRowsByKey(
  snapshot: ProcessSnapshot,
  keys?: ReadonlySet<string>,
): Map<string, ProcessRow[]> {
  const membersByKey = new Map<string, ProcessRow[]>();
  const groupKeyOf = groupKeyReader(snapshot.processes);
  for (const row of snapshot.processes) {
    const key = groupKeyOf(row);
    if (!shouldSampleKey(keys, key)) {
      continue;
    }
    const existing = membersByKey.get(key);
    if (existing === undefined) {
      membersByKey.set(key, [row]);
    } else {
      existing.push(row);
    }
  }
  return membersByKey;
}

function buildMemberBreakdowns(membersByKey: Map<string, ProcessRow[]>): Map<string, MemberMetricSample[]> {
  const breakdowns = new Map<string, MemberMetricSample[]>();
  for (const [key, rows] of membersByKey) {
    const isPlainSingleton = rows.length === 1 && rowIdentityKey(rows[0]) === key;
    if (isPlainSingleton) {
      continue;
    }
    breakdowns.set(
      key,
      rows.map((row) => ({
        key: rowIdentityKey(row),
        pid: rowPid(row),
        startedAtUnixMs: rowStartedAt(row),
        name: rowDisplayName(row),
        iconKey: row.statics?.app?.iconKey || undefined,
        cpu: rowCpu(row).value ?? null,
        memory: rowMemory(row).value ?? null,
      })),
    );
  }

  return breakdowns;
}

/**
 * Per-tick member breakdowns keyed by group. Pass `keys` to build only the
 * breakdowns currently tracked detail histories need; omit it to sample every
 * group.
 */
export function sampleMembers(
  snapshot: ProcessSnapshot,
  keys?: ReadonlySet<string>,
): Map<string, MemberMetricSample[]> {
  return buildMemberBreakdowns(sampleMemberRowsByKey(snapshot, keys));
}

/**
 * Per-tick CPU and memory totals under the same keys {@link resolveSelection}
 * uses. Pass `keys` to sample only tracked detail histories; omit it for all.
 */
export function sampleMetrics(snapshot: ProcessSnapshot, keys?: ReadonlySet<string>): Map<string, MetricSample> {
  const samples = new Map<string, MetricSample>();

  const fold = (key: string, row: ProcessRow) => {
    const existing = samples.get(key);
    const cpu = addSample(existing?.cpu ?? null, rowCpu(row));
    const memory = addSample(existing?.memory ?? null, rowMemory(row));
    samples.set(key, { cpu, memory });
  };

  const groupKeyOf = groupKeyReader(snapshot.processes);
  for (const row of snapshot.processes) {
    const groupKeyValue = groupKeyOf(row);
    if (shouldSampleKey(keys, groupKeyValue)) {
      fold(groupKeyValue, row);
    }
    const identityKey = rowIdentityKey(row);
    if (identityKey !== groupKeyValue && shouldSampleKey(keys, identityKey)) {
      fold(identityKey, row);
    }
  }

  return samples;
}

/**
 * Reorders freshly ranked items to match a previously rendered identity order,
 * so a list can pin row positions while the pointer or focus is inside it (a
 * live re-rank would move rows between aiming and clicking). Only the order is
 * held; the items and their values are the fresh ones. New arrivals append
 * after the pinned rows so they never displace a row mid-list; vanished
 * identities drop out naturally. Shared by every pinned list (groups, detail
 * members, inline expanded children).
 */
export function pinOrder<Item, Key>(
  items: Item[],
  getKey: (item: Item) => Key,
  pinnedKeys: Key[],
): Item[] {
  if (pinnedKeys.length === 0) {
    return items;
  }

  const rankByKey = new Map(pinnedKeys.map((key, index) => [key, index] as const));
  const pinned: Item[] = [];
  const fresh: Item[] = [];
  for (const item of items) {
    (rankByKey.has(getKey(item)) ? pinned : fresh).push(item);
  }
  pinned.sort((left, right) => (rankByKey.get(getKey(left)) ?? 0) - (rankByKey.get(getKey(right)) ?? 0));

  return [...pinned, ...fresh];
}

/** Stable identity reader for a group, for order-pinning the list. */
export function groupKey(group: ProcessGroup): string {
  return group.key;
}

/**
 * Finds one group by key for the detail view, folding only the matching rows
 * through the same {@link buildGroupRow} path the list uses, so the
 * representative and member order match the list the user opened from.
 * Undefined when the group is gone (its processes all exited).
 */
export function findGroupByKey(
  snapshot: ProcessSnapshot,
  sort: SortMode,
  key: string,
): ProcessGroup | undefined {
  let group: GroupAccumulator | undefined;
  const groupKeyOf = groupKeyReader(snapshot.processes);

  for (const row of snapshot.processes) {
    if (groupKeyOf(row) !== key) {
      continue;
    }
    if (group === undefined) {
      group = createGroupAccumulator(key, row, sort);
    } else {
      addRowToGroup(group, row, sort);
    }
  }

  return group && buildGroupRow(group, sort, snapshot.icons);
}

/** Returns the members with `representative` hoisted to index 0. */
function representativeFirst(members: ProcessRow[], representative: ProcessRow): ProcessRow[] {
  if (members[0] === representative) {
    return members;
  }
  return [representative, ...members.filter((member) => member !== representative)];
}

/**
 * A single-member {@link ProcessGroup} wrapping one row, so drilling into a
 * member reuses `buildProcessDetail` unchanged. The key is the row's singleton
 * identity, distinct from any app-bundle group key.
 */
export function singleProcessGroup(row: ProcessRow, sort: SortMode, icons: IconTable): ProcessGroup {
  const group = buildGroupRow(createGroupAccumulator(rowIdentityKey(row), row, sort), sort, icons);
  return { ...group, openSelection: rowSelection(row) };
}

/**
 * Resolves a {@link DetailSelection} against the current snapshot, or
 * undefined when it is gone. A process selection that carried an exact start
 * time resolves only on an exact (pid, started_at) match - if the PID was
 * reused the drill-in falls back up the stack rather than silently showing an
 * unrelated process; only a selection with no recorded start time falls back
 * to PID alone.
 */
export function resolveSelection(
  snapshot: ProcessSnapshot,
  sort: SortMode,
  selection: DetailSelection,
): ProcessGroup | undefined {
  if (selection.kind === "group") {
    return findGroupByKey(snapshot, sort, selection.key);
  }

  const matches = snapshot.processes.filter((row) => rowPid(row) === selection.pid);
  if (matches.length === 0) {
    return undefined;
  }

  if (selection.startedAtUnixMs !== undefined) {
    const exact = matches.find((row) => rowStartedAt(row) === selection.startedAtUnixMs);
    return exact ? singleProcessGroup(exact, sort, snapshot.icons) : undefined;
  }

  return singleProcessGroup(matches[0], sort, snapshot.icons);
}
