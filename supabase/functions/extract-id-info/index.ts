// extract-id-info/index.ts
// Reads name and address from a Philippine government ID with Gemini, to
// pre-fill the Supplier registration form. This runs BEFORE an account exists,
// so it cannot require a login. Instead it is protected by:
//   - a server-side rate limit per client IP and a global cap (database-backed),
//   - strict image validation (type, size, dimensions, completeness) before
//     any call to Gemini,
//   - generic error messages; the Gemini key and responses are never logged
//     or returned.
// Deploy with --no-verify-jwt (public by design).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validatePhotoDataUrl } from "../_shared/supplier_registration_validation.mjs";

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_BODY_BYTES = 15 * 1024 * 1024;
const PER_IP_LIMIT = 8;          // scans per window
const PER_IP_WINDOW_SECONDS = 600;
const GLOBAL_LIMIT = 300;        // scans per hour across all clients
const GLOBAL_WINDOW_SECONDS = 3600;
const GEMINI_TIMEOUT_MS = 12000;
const MAX_FIELD_LENGTH = 200;

const PROMPT = `This is a Philippine government-issued ID (front side). Extract the following fields and return ONLY valid JSON with exactly these keys:
{"first_name": "...", "last_name": "...", "address": "..."}

Rules:
- first_name: given name(s) only, no middle name, no surname
- last_name: surname/family name only
- address: full permanent address as printed on the ID; if not present use ""
- If a field cannot be read or is not present, use ""
- Return ONLY the JSON object, no explanation, no markdown code fences`;

function respond(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", ...extra },
  });
}

function toTitleCase(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .slice(0, MAX_FIELD_LENGTH)
    .toLocaleLowerCase("en-PH")
    .replace(/(^|[^\p{L}\p{N}])\p{L}/gu, (match) => match.toLocaleUpperCase("en-PH"));
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "unknown";
}

async function callGemini(apiKey: string, model: string, body: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const declaredLength = Number(req.headers.get("content-length") ?? "0");
    if (declaredLength > MAX_BODY_BYTES) return respond({ error: "The image is too large." }, 413);

    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return respond({ error: "The image is too large." }, 413);

    let payload: { image_data_url?: unknown };
    try { payload = JSON.parse(text); }
    catch { return respond({ error: "Invalid request." }, 400); }

    let image: { mimeType: string; bytes: Uint8Array };
    try {
      image = validatePhotoDataUrl(payload.image_data_url, { label: "ID photo" });
    } catch (validationError) {
      return respond({ error: validationError instanceof Error ? validationError.message : "Invalid image." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const apiKey      = Deno.env.get("GEMINI_API_KEY") ?? "";
    if (!supabaseUrl || !serviceKey || !apiKey) {
      console.error("extract-id-info: server configuration is incomplete");
      return respond({ error: "ID scanning is temporarily unavailable." }, 503);
    }

    // Rate limit before any paid call; fail closed if the limiter is unavailable.
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const ipKey = `id-scan:ip:${await sha256Hex(clientIp(req))}`;
    for (const [key, limit, windowSeconds] of [
      [ipKey, PER_IP_LIMIT, PER_IP_WINDOW_SECONDS],
      ["id-scan:global", GLOBAL_LIMIT, GLOBAL_WINDOW_SECONDS],
    ] as [string, number, number][]) {
      const { data, error } = await db.rpc("consume_public_rate_limit", {
        p_key: key, p_limit: limit, p_window_seconds: windowSeconds,
      });
      if (error) {
        console.error("extract-id-info: rate limiter unavailable");
        return respond({ error: "ID scanning is temporarily unavailable." }, 503);
      }
      if (!data?.allowed) {
        const retry = String(data?.retry_after_seconds ?? 60);
        return respond({ error: "Too many scan attempts. Please wait a few minutes and try again." }, 429, { "Retry-After": retry });
      }
    }

    let base64 = "";
    {
      const chunk = 0x8000;
      const parts: string[] = [];
      for (let i = 0; i < image.bytes.length; i += chunk) {
        parts.push(String.fromCharCode(...image.bytes.subarray(i, i + chunk)));
      }
      base64 = btoa(parts.join(""));
    }

    const body = JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: image.mimeType, data: base64 } }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 300, responseMimeType: "application/json" },
    });

    const models = ["gemini-2.5-flash-lite", "gemini-flash-lite-latest", "gemini-2.5-flash", "gemini-flash-latest"];
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    let response: Response | null = null;
    let sawTimeout = false;
    outer: for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await callGemini(apiKey, model, body);
          if (r.ok) { response = r; break outer; }
          await r.body?.cancel();
          console.error(`extract-id-info: Gemini ${model} returned ${r.status}`);
          // Retry only on transient errors (overload, rate limit, server error).
          if (r.status !== 503 && r.status !== 429 && r.status !== 500) break;
        } catch (fetchError) {
          sawTimeout = sawTimeout || (fetchError instanceof DOMException && fetchError.name === "AbortError");
          console.error(`extract-id-info: Gemini ${model} request failed`);
        }
        await sleep(200 * (attempt + 1));
      }
    }

    if (!response) {
      return respond({ error: sawTimeout ? "The ID scan timed out. Please try again." : "The ID scan service is unavailable. Please enter your details manually." }, 502);
    }

    let parsed: Record<string, unknown> = {};
    try {
      const data = await response.json();
      const raw = String(data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}");
      const cleaned = raw.replace(/```json?\n?/g, "").replace(/```/g, "").trim();
      const value = JSON.parse(cleaned);
      if (value && typeof value === "object" && !Array.isArray(value)) parsed = value as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    return respond({
      first_name: toTitleCase(parsed.first_name),
      last_name:  toTitleCase(parsed.last_name),
      address:    toTitleCase(parsed.address),
    });
  } catch (error) {
    console.error("extract-id-info: unexpected error", error instanceof Error ? error.name : "unknown");
    return respond({ error: "The ID scan failed. Please enter your details manually." }, 500);
  }
});
