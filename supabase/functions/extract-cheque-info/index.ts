// extract-cheque-info/index.ts
// Business Owner only. Reads a photo of a cheque with Gemini vision and
// returns the cheque number, issuing bank, payee and cheque date (plus amount
// for cross-checking) so the "Mark as Paid" modal can pre-fill them. With
// document_type = "bank_transfer" it instead reads a transfer receipt
// (reference, banks, recipient, last 4 digits, date). The result is a suggestion only:
// the Business Owner reviews it before anything is recorded.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PROMPT = `This is a photo of a Philippine bank cheque. Extract the following and return ONLY valid JSON with exactly these keys:
{"cheque_number": "...", "payee": "...", "amount": "...", "bank_name": "...", "cheque_date": "..."}

Rules:
- cheque_number: the cheque/check serial number (usually 6-10 digits, printed at the top right or in the MICR line at the bottom). Digits only, no spaces.
- payee: the name written after "Pay to the order of"; "" if unreadable
- amount: the numeric amount in figures only (digits, optional decimal point, no currency symbol or commas); "" if unreadable
- bank_name: the issuing bank name; "" if unreadable
- cheque_date: the date written on the cheque as YYYY-MM-DD; "" if unreadable or ambiguous
- If a field cannot be read with confidence, use "". Never guess or invent a value.
- Return ONLY the JSON object, no explanation, no markdown code fences`;

const TRANSFER_PROMPT = `This is a receipt or screenshot of a Philippine bank transfer (online banking, InstaPay, PESONet or a bank-issued transfer slip). Extract the following and return ONLY valid JSON with exactly these keys:
{"reference_number": "...", "sender_bank": "...", "receiver_bank": "...", "recipient_name": "...", "recipient_account_number": "...", "amount": "...", "transfer_date": "..."}

Rules:
- reference_number: the transaction / reference / confirmation number exactly as shown (letters, digits, hyphens; no spaces); "" if unreadable
- sender_bank: the bank the money was sent FROM (the payer's bank); "" if not shown
- receiver_bank: the bank the money was sent TO (the recipient's bank); "" if not shown
- recipient_name: the name of the person or business that RECEIVED the money; "" if not shown
- recipient_account_number: the recipient's account number as shown (it may be masked, e.g. ****4523); "" if not shown
- amount: the numeric amount in figures only (digits, optional decimal point, no currency symbol or commas); "" if unreadable
- transfer_date: the transfer date as YYYY-MM-DD; "" if unreadable or ambiguous
- If a field cannot be read with confidence, use "". Never guess or invent a value.
- Return ONLY the JSON object, no explanation, no markdown code fences`;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

// Only a real calendar date in YYYY-MM-DD form is returned; anything else is "".
function isoDate(v: unknown): string {
  const s = str(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwtMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!jwtMatch) return json({ error: "Unauthorized: missing authorization token." }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
    const { data: { user }, error: authErr } = await supabase.auth.getUser(jwtMatch[1]);
    if (authErr || !user) return json({ error: "Unauthorized: invalid or expired token." }, 401);

    const { data: profile } = await supabase
      .from("users").select("roles!inner(role_name)").eq("user_id", user.id).single();
    const role = (profile as { roles?: { role_name?: string } } | null)?.roles?.role_name ?? "";
    if (role !== "Business Owner") return json({ error: "Forbidden: Business Owner only." }, 403);

    const { image_data_url, document_type } = await req.json();
    const isTransfer = document_type === "bank_transfer";
    const subject = isTransfer ? "transfer receipt" : "cheque";
    // Transfer receipts may also be PDFs; cheques are photos only.
    const match = typeof image_data_url === "string"
      ? image_data_url.match(isTransfer
        ? /^data:(image\/[^;]+|application\/pdf);base64,(.+)$/
        : /^data:(image\/[^;]+);base64,(.+)$/)
      : null;
    if (!match) return json({ error: `A ${subject} image is required.` }, 400);

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) return json({ error: "GEMINI_API_KEY not configured" }, 500);

    const body = JSON.stringify({
      contents: [{ parts: [{ text: isTransfer ? TRANSFER_PROMPT : PROMPT }, { inline_data: { mime_type: match[1], data: match[2] } }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 400,
        responseMimeType: "application/json",
        // Same verified-fast models and thinking-off setting used by ai-faq.
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    let text = "";
    let lastErr = "";
    for (const model of ["gemini-3.1-flash-lite", "gemini-3.6-flash"]) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal },
        );
        if (!r.ok) { lastErr = `Gemini error ${r.status} (${model})`; continue; }
        const data = await r.json();
        text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
        if (text) break;
      } catch (e) {
        lastErr = `Gemini request failed (${model}): ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        clearTimeout(timer);
      }
    }
    if (!text) {
      console.error("extract-cheque-info:", lastErr);
      return json({ error: `Could not read the ${subject}. Please enter the details manually.` }, 502);
    }

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch {
      return json({ error: `Could not read the ${subject}. Please enter the details manually.` }, 422);
    }

    if (isTransfer) {
      // Only the last four digits of the recipient account ever leave this function.
      const digits = str(parsed.recipient_account_number).replace(/\D/g, "");
      return json({
        reference_number: str(parsed.reference_number).replace(/[^A-Za-z0-9-]/g, ""),
        sender_bank: str(parsed.sender_bank),
        receiver_bank: str(parsed.receiver_bank),
        recipient_name: str(parsed.recipient_name),
        account_last4: digits.length >= 4 ? digits.slice(-4) : "",
        amount: str(parsed.amount).replace(/[^0-9.]/g, ""),
        transfer_date: isoDate(parsed.transfer_date),
      });
    }

    return json({
      cheque_number: str(parsed.cheque_number).replace(/[^A-Za-z0-9-]/g, ""),
      payee: str(parsed.payee),
      amount: str(parsed.amount).replace(/[^0-9.]/g, ""),
      bank_name: str(parsed.bank_name),
      cheque_date: isoDate(parsed.cheque_date),
    });
  } catch (err) {
    console.error("extract-cheque-info error:", err);
    return json({ error: "Scan failed. Please enter the details manually." }, 500);
  }
});
