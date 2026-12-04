// Stub of the Supabase client for the laboratory queue page. The real
// AuthProvider and InspectionQueuePage are used. assess_moisture() responses are
// scripted per value so out-of-order and failing lookups can be reproduced.
const user = { id: "lab-user", email: "lab@example.test" };
const session = { user, access_token: "t" };
const delivery = {
  delivery_id: "d1", delivery_source: "Contract-based", delivery_date: "2026-12-04", delivery_status: "Weighed",
  created_at: "2026-12-04T01:00:00Z", batch_number: 1,
  supplier: { user_id: "s1", first_name: "Sup", last_name: "Plier", phone: "1" },
  contract: null, delivery_allocations: [], walkin_supplier: null, weighing_records: [{ net_weight_kg: 1000 }],
};
export const log = { rpc: [], inserts: [], updates: [], submits: [] };
export const controls = {
  // value -> { delay, result } where result is the rpc response { data, error }
  script: {},
  default: { delay: 0, result: { data: { ok: true, result: "Accepted", discount_value: 1.5, discount_id: 1 }, error: null } },
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
window.labFixture = { log, controls };
const builder = (table) => {
  let op = "select", payload;
  const b = {
    select() { return b; }, eq() { return b; }, order() { return b; }, limit() { return b; },
    insert(v) { op = "insert"; payload = v; log.inserts.push({ table, v }); return b; },
    update(v) { op = "update"; payload = v; log.updates.push({ table, v }); return b; },
    async single() { return { data: table === "laboratory_inspections" ? { inspection_id: "i1" } : null, error: null }; },
    then(res, rej) { return Promise.resolve({ data: table === "deliveries" && op === "select" ? [delivery] : null, error: null }).then(res, rej); },
  };
  void payload; return b;
};
export const supabase = {
  auth: {
    onAuthStateChange(cb) { queueMicrotask(() => cb("INITIAL_SESSION", session)); return { data: { subscription: { unsubscribe() {} } } }; },
    async signOut() { return { error: null }; }, admin: { async signOut() { return { error: null }; } },
  },
  from: builder,
  async rpc(name, args) {
    if (name === "submit_lab_assessment") {
      // Mirrors the server: it recomputes the result from the moisture value.
      const mc = args.p_moisture;
      const scripted = controls.script[String(mc)]?.result?.data;
      const result = mc > 20.2 ? "Rejected" : "Accepted";
      const discount = result === "Rejected" ? 0 : mc < 5 ? 0 : (scripted?.discount_value ?? 1.5);
      const response = { data: { ok: true, result, moisture: mc, discount_value: discount, already_processed: false, notification: "sent" }, error: null };
      log.submits.push({ args, response: response.data });
      return response;
    }
    log.rpc.push({ name, args });
    const s = controls.script[String(args.p_mc)] ?? controls.default;
    if (s.delay) await sleep(s.delay);
    return s.result;
  },
  channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; },
  removeChannel() {},
  storage: { from() { return { upload: async () => ({ error: null }) }; } },
};
