#ifndef MOSTATS_METRICS_MEMORY_PROBE_H_
#define MOSTATS_METRICS_MEMORY_PROBE_H_

#include "gen/memory.pb.h"

namespace mostats {

// Reads an Activity Monitor-style memory composition into the generated
// response: app + wired + compressed + cached + free sum to total.
//
// Reclaimable file cache is subtracted from "used" (app + wired + compressed)
// and reported separately so the UI does not present cache as pressure. The
// kernel's memory pressure level and swap usage ride along as the health
// signal. On a VM statistics failure the response is marked unavailable. See
// memory_probe.cc for the page-counter sources and math.
void ReadMemoryUsage(MemoryUsage* response);

}  // namespace mostats

#endif  // MOSTATS_METRICS_MEMORY_PROBE_H_
