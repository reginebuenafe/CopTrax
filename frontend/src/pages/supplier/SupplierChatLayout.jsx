import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import {
  LuSend, LuCoins, LuCheck, LuX, LuPencil,
  LuClock, LuFileText, LuStar, LuCheckCheck, LuMessageSquare, LuArrowLeft, LuBot,
} from "react-icons/lu";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../contexts/AuthContext";
import ProposePriceModal from "../../components/ProposePriceModal";
import SupplierContractReviewModal from "../../components/SupplierContractReviewModal";
import ContractDocumentModal from "../../components/ContractDocumentModal";
import MoistureContentTable from "../../components/MoistureContentTable";
import { usePersistentProposalModal } from "../../hooks/usePersistentProposalModal";
import { formatMessageText } from "../../utils/formatMessageText";
import { invokeAiFaq } from "../../utils/aiFaq";
import TypingIndicator from "../../components/TypingIndicator";
import { useChatTyping } from "../../hooks/useChatTyping";
import { chatActivityLabel, conversationChatTopic } from "../../utils/chatTyping";
import { actionableProposalIndex } from "../../utils/negotiationMessages";
import { proposalHistoryItems } from "../../utils/proposalHistory";
import ProposalHistoryLine from "../../components/ProposalHistoryLine";
import { BUSINESS_OWNER_PRESENCE_CHANNEL } from "../../utils/presenceChannels";
import { useIsFirstTimeSupplier } from "../../hooks/useIsFirstTimeSupplier";
import { FirstTimePricingNotice, SpotPriceBasis } from "../../components/FirstTimePricingNotice";
import { FIRST_TIME_OFFER_MESSAGE, FIRST_TIME_COUNTER_MESSAGE } from "../../utils/supplierPricing";
import { useChatEntryScroll } from "../../hooks/useChatEntryScroll";

import ConfirmDialog from "../../components/ConfirmDialog";
// Hard cap on a single chat message's length — matches the DB check
// constraint added for defense-in-depth (see migration 20260917000064).
const MAX_MESSAGE_LENGTH = 2000;

const SUPPLIER_QUICK_SUGGESTIONS = [
  "I'll review the contract shortly.",
  "Can I receive payment earlier?",
  "What moisture content is acceptable?",
];

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

// Dynamic chat date/time separator label (Messenger-style)
function fmtMsgDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.floor((todayStart - msgDayStart) / 86_400_000);
  const time = d.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 0) return time;
  if (diffDays < 7)  return `${d.toLocaleDateString("en-PH", { weekday: "short" })} ${time}`;
  return `${d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}, ${time}`;
}

function peso(n) {
  return "₱" + Number(n ?? 0).toLocaleString("en-PH", { minimumFractionDigits: 2 });
}

/** Small pill clearly marking a message/proposal as AI-generated on behalf of the Business Owner. */
function AiBadge({ className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-[#EDE7FE] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#5B21B6] ${className}`}
      title="This response was generated automatically by the CopTrax AI Assistant on behalf of NERC Copra Trading."
    >
      <LuBot className="h-3 w-3" /> AI Assistant
    </span>
  );
}

// ── Contract card shown in chat ───────────────────────────────────────────────
function ContractCard({ contractData, onReviewSign, onView, signed, pendingOwnerReview, isAiGenerated }) {
  const awaitingAction = !signed && !pendingOwnerReview; // still needs Supplier signature
  return (
    <div className="my-3 flex flex-col items-start px-1 sm:px-4">
      {isAiGenerated && <AiBadge className="mb-1 ml-1" />}
      <div className="w-72 max-w-full rounded-2xl rounded-bl-sm border border-[#A2D5AB] bg-[#EDF7EF] p-4 text-[#3D2B1F] shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2E7D32] text-white">
            <LuFileText className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-sm">{contractData.contract_number}</p>
            <p className="text-xs text-[#5F7D63]">
              {signed ? "Signed & Active" : pendingOwnerReview ? "Awaiting Business Owner's approval" : "Awaiting your signature"}
            </p>
          </div>
        </div>
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-[#8B7355]">Price/kg</span>
            <span className="font-semibold">{peso(contractData.price_per_kg)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8B7355]">Volume</span>
            <span className="font-bold">{contractData.contracted_tons} tons</span>
          </div>
          {contractData.due_date && (
            <div className="flex justify-between">
              <span className="text-[#8B7355]">Due Date</span>
              <span className="font-semibold">{fmtDate(contractData.due_date)}</span>
            </div>
          )}
        </div>
        {awaitingAction && onReviewSign && (
          <button
            onClick={onReviewSign}
            className="mt-3 w-full rounded-xl bg-white py-2 text-xs font-bold text-[#17682D] shadow-sm ring-1 ring-[#A2D5AB]/50 transition-all hover:bg-[#F7FCF8]"
          >
            Review & Sign Contract
          </button>
        )}
        {awaitingAction && !onReviewSign && (
          <div className="mt-3 w-full rounded-xl bg-white py-2 text-center text-xs text-[#8B7355] ring-1 ring-[#A2D5AB]/40">
            Loading contract details…
          </div>
        )}
        {pendingOwnerReview && (
          <div className="mt-3 space-y-1.5">
            <div className="w-full rounded-xl bg-amber-50 py-1.5 text-center text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
              ⏳ You've signed — awaiting NERC's review
            </div>
            {onView && (
              <button
                onClick={onView}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-[#17682D] ring-1 ring-[#A2D5AB]/50 transition-all hover:bg-[#F7FCF8]"
              >
                <LuFileText className="w-3.5 h-3.5" /> View Contract Document
              </button>
            )}
          </div>
        )}
        {signed && (
          <div className="mt-3 space-y-1.5">
            <div className="w-full rounded-xl bg-[#D9EFDE] py-1.5 text-center text-xs font-semibold text-[#17682D]">
              ✓ Contract Active
            </div>
            {onView && (
              <button
                onClick={onView}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-[#17682D] ring-1 ring-[#A2D5AB]/50 transition-all hover:bg-[#F7FCF8]"
              >
                <LuFileText className="w-3.5 h-3.5" /> View Contract Document
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Proposal card ─────────────────────────────────────────────────────────────
function ProposalCard({ proposal, submittedByMe, onAccept, onReject, onCounter, pricing }) {
  return (
    <div className="flex flex-col items-center my-3 px-1 sm:px-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#AFCDB2] bg-[#FFFEFB] p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <LuCoins className="w-4 h-4 text-[#2d5a27]" />
          <p className="text-sm font-bold text-[#2d5a27]">
            {submittedByMe ? "Your Proposal" : "Incoming Counteroffer"}
          </p>
          {!submittedByMe && proposal.is_ai_generated && <AiBadge />}
          <span className="ml-auto text-xs bg-amber-50 text-amber-700 font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
            <LuClock className="w-3 h-3" /> Pending
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="bg-[#f5f0e8] rounded-xl px-3 py-2">
            <p className="text-xs text-[#8b7355]">Price per kg</p>
            <p className="font-bold text-[#3d2b1f]">₱{Number(proposal.proposed_price_per_kg).toFixed(2)}</p>
          </div>
          <div className="bg-[#f5f0e8] rounded-xl px-3 py-2">
            <p className="text-xs text-[#8b7355]">Volume</p>
            <p className="font-bold text-[#3d2b1f]">{proposal.proposed_volume_tons} tons</p>
          </div>
        </div>
        {!submittedByMe && pricing.isFirstTimeSupplier && <SpotPriceBasis spotPrice={pricing.spotPrice} offerPrice={proposal.proposed_price_per_kg} />}
        {submittedByMe ? (
          <div className="text-center py-2 text-xs text-[#b09a7a] italic">
            Awaiting NERC's response…
          </div>
        ) : (
          <div className="flex gap-2">
            <button onClick={onAccept} disabled={!onAccept}
              className="flex-1 flex items-center justify-center gap-1.5 bg-[#e8f0e5] text-[#2d5a27] font-semibold text-xs py-2 rounded-xl hover:bg-[#d4e5cf] transition-all disabled:opacity-50 disabled:cursor-not-allowed">
              <LuCheck className="w-3.5 h-3.5" /> Accept
            </button>
            <button onClick={onCounter} disabled={!pricing.canCounter || !onCounter}
              title={pricing.isFirstTimeSupplier ? FIRST_TIME_COUNTER_MESSAGE : "Send a counteroffer"}
              className="flex-1 flex items-center justify-center gap-1.5 bg-[#f5f0e8] text-[#5c4a32] font-semibold text-xs py-2 rounded-xl hover:bg-[#ebe5d5] transition-all disabled:opacity-50 disabled:cursor-not-allowed">
              <LuPencil className="w-3.5 h-3.5" /> Counter
            </button>
            <button onClick={onReject} disabled={!onReject}
              className="flex-1 flex items-center justify-center gap-1.5 bg-red-50 text-red-600 font-semibold text-xs py-2 rounded-xl hover:bg-red-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed">
              <LuX className="w-3.5 h-3.5" /> Decline
            </button>
          </div>
        )}
        {!submittedByMe && pricing.isFirstTimeSupplier && <p className="mt-3 text-xs leading-relaxed text-brown-mid">{FIRST_TIME_OFFER_MESSAGE}</p>}
      </div>
    </div>
  );
}

export default function SupplierChatLayout() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const pricing = useIsFirstTimeSupplier(user?.id, { refreshKey: conversationId });
  const { refresh: refreshPricing } = pricing;

  // Middle panel
  const [currentConv, setCurrentConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const { activity, humans: typingPeople, assistants: thinkingAssistants } = useChatTyping({
    conversationId, user, profile, aiSenderId: currentConv?.business_owner_id,
  });
  const [proposalActing, setProposalActing] = useState(false);
  const [declineTarget, setDeclineTarget] = useState(null);
  const {
    modalState: proposalModalState,
    openPropose: persistOpenPropose,
    openCounter: persistOpenCounter,
    clearModal: clearProposalModal,
  } = usePersistentProposalModal({
    storageKey: `coptrax:proposal-modal:supplier-chat:${user?.id ?? "anonymous"}`,
    conversationId,
  });
  const showProposeModal = proposalModalState?.type === "propose";
  const openPropose = () => { if (pricing.canSubmitProposal) persistOpenPropose(); };
  const openCounter = proposal => { if (pricing.canCounter) persistOpenCounter(proposal); };
  useEffect(() => {
    if (!pricing.isFirstTimeSupplier || proposalModalState?.type !== "counter") return;
    const timer = window.setTimeout(clearProposalModal, 0);
    return () => window.clearTimeout(timer);
  }, [pricing.isFirstTimeSupplier, proposalModalState, clearProposalModal]);
  const counterModal = proposalModalState?.type === "counter" ? proposalModalState.proposal : null;
  const [signContract, setSignContract] = useState(null);
  const [viewContract, setViewContract] = useState(null);
  const [resolvingConversation, setResolvingConversation] = useState(!conversationId);
  const [onlineBusinessOwnerIds, setOnlineBusinessOwnerIds] = useState(() => new Set());
  const scrollContainerRef = useRef(null);
  // Synchronous guard (in addition to the proposalActing state) so a fast
  // double-click can't fire two accept/decline calls before React commits
  // the state update from the first click.
  const proposalActingRef = useRef(false);

  // Right panel
  const [contracts, setContracts] = useState([]);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    if (!user?.id) return undefined;
    if (conversationId) {
      const timer = window.setTimeout(() => setResolvingConversation(false), 0);
      return () => window.clearTimeout(timer);
    }

    let cancelled = false;
    const resolveConversation = async () => {
      setResolvingConversation(true);
      const { data: existing } = await supabase
        .from("conversations")
        .select("conversation_id, status")
        .eq("supplier_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      let targetId = existing?.conversation_id ?? null;
      if (targetId && existing.status !== "Open") {
        const [{ count: messageCount }, { count: proposalCount }] = await Promise.all([
          supabase.from("messages").select("message_id", { count: "exact", head: true }).eq("conversation_id", targetId),
          supabase.from("proposal_forms").select("proposal_id", { count: "exact", head: true }).eq("conversation_id", targetId),
        ]);
        if ((messageCount ?? 0) === 0 && (proposalCount ?? 0) === 0) {
          await supabase.from("conversations").update({ status: "Open" }).eq("conversation_id", targetId);
        }
      }

      if (!targetId) {
        const { data: owners } = await supabase
          .from("users")
          .select("user_id, roles!inner(role_name)")
          .eq("roles.role_name", "Business Owner")
          .eq("account_status", "Active")
          .limit(1);
        const ownerId = owners?.[0]?.user_id;
        if (ownerId) {
          const { data: created } = await supabase
            .from("conversations")
            .upsert(
              { supplier_id: user.id, business_owner_id: ownerId, status: "Open" },
              { onConflict: "supplier_id,business_owner_id" },
            )
            .select("conversation_id")
            .single();
          targetId = created?.conversation_id ?? null;
        }
      }

      if (!cancelled && targetId) {
        navigate(`/dashboard/supplier/conversations/${targetId}`, { replace: true });
      }
      if (!cancelled) setResolvingConversation(false);
    };
    resolveConversation();
    return () => { cancelled = true; };
  }, [conversationId, navigate, user?.id]);

  useEffect(() => {
    const channel = supabase.channel(BUSINESS_OWNER_PRESENCE_CHANNEL);
    const syncPresence = () => {
      setOnlineBusinessOwnerIds(new Set(Object.keys(channel.presenceState())));
    };
    channel.on("presence", { event: "sync" }, syncPresence)
      .on("broadcast", { event: "ai_thinking" }, activity.receiveAi).subscribe();
    return () => supabase.removeChannel(channel);
  }, [activity]);

  // ── Load conversations ────────────────────────────────────────────────────
  // ── Load chat ─────────────────────────────────────────────────────────────
  const loadChat = useCallback(async (convId) => {
    setChatLoading(true);
    setMessages([]); setProposals([]); setCurrentConv(null); setContracts([]);

    const [conversationResult, messageResult, proposalResult] = await Promise.all([
      supabase.from("conversations")
        .select("*, business_owner:business_owner_id(user_id, first_name, last_name, email)")
        .eq("conversation_id", convId).single(),
      supabase.from("messages").select("*").eq("conversation_id", convId).order("sent_at", { ascending: true }),
      supabase.from("proposal_forms").select("*").eq("conversation_id", convId).order("submitted_at", { ascending: true }),
    ]);

    const error = conversationResult.error ?? messageResult.error ?? proposalResult.error;
    if (error) {
      console.error("Failed to refresh negotiation:", error);
      setChatLoading(false);
      alert("Unable to refresh negotiation. Please reload before responding to an offer.");
      return;
    }
    const conv = conversationResult.data;
    const msgs = messageResult.data;
    const props = proposalResult.data;
    setCurrentConv(conv);
    setMessages(msgs ?? []);
    setProposals(props ?? []);

    if (conv) {
      const { data: contractData } = await supabase
        .from("contracts")
        .select("contract_id, contract_number, status, negotiated_price_per_kg, contracted_tons, due_date, contract_hash, contract_document_url")
        .eq("supplier_id", user.id)
        .order("created_at", { ascending: false });
      setContracts(contractData ?? []);
    }

    setChatLoading(false);
  }, [user.id]);

  useEffect(() => {
    if (conversationId) loadChat(conversationId);
  }, [conversationId, loadChat]);

  // ── Realtime ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!conversationId) return;
    const channel = supabase.channel(conversationChatTopic(conversationId))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
        payload => {
          const m = payload.new;
          if (!m || m.conversation_id !== conversationId) return; // belt-and-suspenders guard
          activity.messageReceived(m);
          setMessages(prev =>
            prev.some(x => x.message_id === m.message_id) ? prev : [...prev, m]);
          // Belt-and-suspenders: when the BO inserts a Contract Form message (acceptance,
          // contract card, etc.) also refresh proposals. This covers the case where the
          // proposal_forms UPDATE realtime event is delayed or not delivered — ensuring the
          // Accepted status is reflected without waiting for an unreliable UPDATE event.
          if (m.message_type === "Contract Form" && m.sender_id !== user.id) {
            supabase.from("proposal_forms").select("*").eq("conversation_id", conversationId).order("submitted_at", { ascending: true }).then(({ data }) => setProposals(data ?? []));
          }
        })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "proposal_forms", filter: `conversation_id=eq.${conversationId}` },
        () => supabase.from("proposal_forms").select("*").eq("conversation_id", conversationId).order("submitted_at", { ascending: true }).then(({ data }) => setProposals(data ?? [])))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "proposal_forms", filter: `conversation_id=eq.${conversationId}` },
        () => supabase.from("proposal_forms").select("*").eq("conversation_id", conversationId).order("submitted_at", { ascending: true }).then(({ data }) => setProposals(data ?? [])))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "contracts" },
        () => { refreshPricing(); supabase.from("contracts").select("contract_id, contract_number, status, negotiated_price_per_kg, contracted_tons, due_date, contract_hash, contract_document_url").eq("supplier_id", user.id).order("created_at", { ascending: false }).then(({ data }) => setContracts(data ?? [])); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "contracts" },
        () => { refreshPricing(); supabase.from("contracts").select("contract_id, contract_number, status, negotiated_price_per_kg, contracted_tons, due_date, contract_hash, contract_document_url").eq("supplier_id", user.id).order("created_at", { ascending: false }).then(({ data }) => setContracts(data ?? [])); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: `conversation_id=eq.${conversationId}` },
        ({ new: updated }) => setCurrentConv(prev => prev ? { ...prev, ...updated } : updated));
    const unbindTyping = activity.bindChannel(channel);
    channel.subscribe(activity.channelStatus);
    return () => { unbindTyping(); supabase.removeChannel(channel); };
  }, [conversationId, user.id, activity, refreshPricing]);

  // ── Proposal logic ────────────────────────────────────────────────────────
  const latestProposalIndex = actionableProposalIndex(proposals, currentConv?.status);
  const latestProposal = latestProposalIndex >= 0 ? proposals[latestProposalIndex] : null;
  // Use submitted_by if available (migration 025+); fall back to index parity for legacy rows.
  const latestSubmittedBySupplier = latestProposal
    ? (latestProposal.submitted_by != null
        ? latestProposal.submitted_by === user.id
        : latestProposalIndex % 2 === 0)
    : false;

  const acceptedProposal = [...proposals].reverse().find(p => p.proposal_status === "Accepted") ?? null;
  const threadItems = proposalHistoryItems({ messages, proposals, supplierId: user.id });
  const latestEntryKey = threadItems.at(-1)?.key ?? null;
  const { resumeFollowing, contentRef, bottomRef } = useChatEntryScroll({
    containerRef: scrollContainerRef, conversationKey: conversationId,
    latestEntryKey, enabled: !!conversationId && !chatLoading,
  });

  // ── Supplier accepts BO's counteroffer → auto-generates contract ─────────────
  // All DB writes (proposal status, contract row, PDF) are handled server-side
  // by generate-contract using the service role, because the Supplier's JWT
  // cannot INSERT into contracts (contracts_insert_bo RLS blocks it).
  async function acceptCounter(proposal) {
    if (proposalActingRef.current) return;
    proposalActingRef.current = true;
    setProposalActing(true);

    // Optimistically hide the card immediately
    setProposals(prev => prev.map(p =>
      p.proposal_id === proposal.proposal_id ? { ...p, proposal_status: "Accepted" } : p));

    // On failure, don't assume nothing happened — re-fetch this proposal's
    // true status, since a concurrent accept attempt may have already
    // succeeded (the duplicate-contract error can arrive for the call that
    // lost the race, even though a contract now genuinely exists).
    async function revertToTrueState() {
      await loadChat(conversationId);
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Session expired. Please log in again.");

      const genRes = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-contract`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ proposal_id: proposal.proposal_id }),
      });

      const genData = await genRes.json();
      if (!genRes.ok) {
        await revertToTrueState();
        console.error("acceptCounter: generate-contract failed:", genData);
        alert(`Failed to accept counteroffer: ${genData.error ?? "Unknown error. Check console."}`);
        proposalActingRef.current = false;
        setProposalActing(false);
        return;
      }

      await supabase.from("notifications").insert({
        user_id: currentConv?.business_owner_id, notification_type: "Contract Signed",
        message: `${profile?.first_name ?? "Supplier"} accepted your counteroffer. The contract is being generated.`,
        related_entity_type: "conversations", related_entity_id: conversationId,
      });
    } catch (err) {
      await revertToTrueState();
      console.error("acceptCounter error:", err);
      alert(`Failed to accept counteroffer: ${err.message ?? String(err)}`);
      proposalActingRef.current = false;
      setProposalActing(false);
      return;
    }

    await loadChat(conversationId);
    proposalActingRef.current = false;
    setProposalActing(false);
  }

  async function rejectProposal(proposal) {
    if (proposalActingRef.current) return;
    proposalActingRef.current = true;
    setProposalActing(true);
    // Immediately hide the proposal card
    setProposals(prev => prev.map(p =>
      p.proposal_id === proposal.proposal_id ? { ...p, proposal_status: "Rejected" } : p));
    const { error: declineErr } = await supabase.rpc("decline_current_proposal", {
      p_proposal_id: proposal.proposal_id,
    });

    if (declineErr) {
      console.error("rejectProposal:", declineErr);
      alert(`Failed to decline counteroffer: ${declineErr.message}`);
      await loadChat(conversationId);
      proposalActingRef.current = false;
      setProposalActing(false);
      return;
    }
    await supabase.from("messages").insert({
      conversation_id: conversationId, sender_id: user.id, message_type: "Text",
      message_text: `❌ Counteroffer declined.`,
    });
    await supabase.from("proposal_forms").select("*").eq("conversation_id", conversationId).order("submitted_at", { ascending: true }).then(({ data }) => setProposals(data ?? []));
    proposalActingRef.current = false;
    setProposalActing(false); // was missing — buttons stayed permanently disabled after rejection
  }

  async function sendMessage(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || trimmed.length > MAX_MESSAGE_LENGTH) return;
    activity.stopTyping();
    resumeFollowing();
    setSending(true);
    const { data: newMsg } = await supabase.from("messages").insert({
      conversation_id: conversationId, sender_id: user.id, message_type: "Text", message_text: trimmed,
    }).select().single();
    if (newMsg) {
      // Show immediately for the sender; realtime will echo it but dedup prevents duplicate
      setMessages(prev => prev.some(m => m.message_id === newMsg.message_id) ? prev : [...prev, newMsg]);
    }
    setText("");
    setSending(false);
    // Fire-and-forget: let AI FAQ respond if enabled globally. Bounded,
    // deduped, and error-logged — see utils/aiFaq.js.
    if (newMsg?.message_text) {
      invokeAiFaq(conversationId, newMsg.message_text);
    }
  }

    // ── UPSERT: reuse existing conversation, never create a duplicate ──────
      // Already have one — just navigate to it

    // No existing conversation — create one

  // ── First Pending contract in this supplier's list, for the "Review & Sign" shortcut ─
  const pendingContractRow = contracts.find(c => c.status === "Pending" && c.contract_hash);

  // ── Can the Supplier propose? ────────────────────────────────────────────
  // Rule: allowed unless the supplier already has 3 or more Active contracts.
  // Contract status of the current conversation does NOT block proposing.
  const activeContractCount = contracts.filter(c => c.status === "Active").length;
  const canPropose = pricing.canSubmitProposal && activeContractCount < 3;
  const proposalDisabledReason = pricing.loading
    ? "Checking pricing eligibility…"
    : !pricing.canSubmitProposal ? "Contract history could not be verified. Reopen the chat to try again."
    : activeContractCount >= 3 ? "You already have 3 Active contracts. Complete or wait for one to finish before proposing again."
    : "Submit a price proposal to NERC Copra Trading";
  const businessOwnerId = currentConv?.business_owner_id ?? currentConv?.business_owner?.user_id;
  const isBusinessOwnerOnline = Boolean(
    businessOwnerId && onlineBusinessOwnerIds.has(businessOwnerId),
  );

  return (
    <div role="region" aria-label="Supplier conversation" className="fixed inset-x-0 bottom-0 top-[76px] flex min-h-0 flex-col gap-2 overflow-hidden px-3 pb-5 sm:px-6 sm:pb-6 lg:left-[var(--sidebar-w,0px)] lg:top-[84px] lg:px-8 lg:pb-8">
      <button type="button" onClick={() => navigate("/dashboard/supplier")}
        className="group flex w-fit shrink-0 items-center gap-2 rounded-lg px-1 py-1 text-sm font-semibold text-[#5D4037] transition-colors hover:text-[#17682D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17682D]/40">
        <LuArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        <span>Return to Home</span>
      </button>

      <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-hidden rounded-[22px] bg-[#FAF7EF] p-2 xl:flex-row">

      {/* ── MIDDLE PANEL ──────────────────────────────────────────────────── */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[18px] border border-[#E4D5BD] bg-[#FFFEFB] shadow-[0_1px_2px_rgba(93,64,55,0.04)] xl:h-full">
        {resolvingConversation ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#2d5a27] border-t-transparent" />
          </div>
        ) : !conversationId ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F5E9]">
              <LuMessageSquare className="h-6 w-6 text-[#2E7D32]" />
            </div>
            <p className="mb-1 text-lg font-bold text-[#3d2b1f]">No conversations yet</p>
            <p className="text-sm text-[#8b7355]">Your negotiation will be ready after the first message or proposal.</p>
          </div>
        ) : chatLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="w-7 h-7 border-3 border-[#2d5a27] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {/* Profile and proposal are separate buttons, including on mobile. */}
            <div className="flex shrink-0 items-center gap-3 border-b border-[#E7DCC9] bg-[#FFFEFB] px-4 py-4 sm:px-7">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left hover:bg-[#FAF7EF] transition-colors">
              <div className="relative shrink-0">
                <div className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold text-white ${isBusinessOwnerOnline ? "bg-[#35AB50]" : "bg-[#9CA3AF]"}`}>N</div>
                <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#FFFEFB] ${isBusinessOwnerOnline ? "bg-[#22C55E]" : "bg-[#9CA3AF]"}`} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-base font-extrabold leading-tight text-[#5D4037] sm:text-[18px]">NERC Copra Trading</p>
                <div className="flex items-center gap-2">
                  <p className="text-[#8b7355] text-xs">{isBusinessOwnerOnline ? "Online" : "Offline"}</p>
                </div>
              </div>
            </button>
              {currentConv && (
                <button
                  type="button"
                  onClick={openPropose}
                  disabled={!canPropose}
                  title={proposalDisabledReason}
                  className="flex shrink-0 items-center gap-1.5 text-[11px] sm:text-xs font-semibold px-2 sm:px-3.5 py-2 rounded-xl transition-all bg-[#2d5a27] text-white hover:bg-[#234820] disabled:opacity-50 disabled:cursor-not-allowed">
                  <LuCoins className="w-3.5 h-3.5" /> Propose Price
                </button>
              )}
            </div>

            {pricing.loading && <p role="status" className="shrink-0 px-4 py-2 text-xs text-brown-light">Checking pricing eligibility…</p>}
            {pricing.error && <p role="status" className="shrink-0 px-4 py-2 text-xs text-brown-mid">Contract history could not be verified. Reopen the chat to try again.</p>}
            {pricing.isFirstTimeSupplier && <FirstTimePricingNotice userId={user.id} />}
            {/* Messages */}
            <div ref={scrollContainerRef} data-chat-scroll className="flex-1 min-h-0 overflow-y-auto bg-[#FFFEFB] px-3 py-3 [overflow-anchor:none]">
              <div ref={contentRef} data-chat-content className="flow-root space-y-1">
              {messages.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F5E9]">
                    <LuMessageSquare className="h-6 w-6 text-[#2E7D32]" />
                  </div>
                  <h4 className="mb-2 text-sm font-bold text-[#3D2B1F]">Start Your First Message</h4>
                  <p className="max-w-sm text-xs leading-relaxed text-[#8B7355]">
                    Send a message or submit a price proposal to begin negotiating with NERC Copra Trading.
                  </p>
                  <div className="mt-4 w-full max-w-sm space-y-2">
                    <p className="text-[11px] font-medium uppercase text-[#3D2B1F]/70">Quick Actions:</p>
                    <button type="button" onClick={() => setText("I'd like to propose a price.")}
                      className="w-full rounded-lg bg-blue-50 px-3 py-2 text-[11px] font-medium text-blue-700 transition-colors hover:bg-blue-100">
                      Send First Message
                    </button>
                    <button type="button" onClick={openPropose} disabled={!canPropose} title={proposalDisabledReason}
                      className="w-full rounded-lg bg-green-50 px-3 py-2 text-[11px] font-medium text-green-700 transition-colors hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed">
                      Submit Price Proposal
                    </button>
                  </div>
                </div>
              )}
              {threadItems.map((item, index) => {
                if (item.type === "proposal") return (
                  <div key={item.key} data-chat-entry={item.key}>
                    <ProposalHistoryLine {...item.history} />
                    {item.decision && <ProposalHistoryLine {...item.decision} />}
                    {item.data.proposal_id === latestProposal?.proposal_id && (
                      <>
                      <ProposalCard
                        proposal={latestProposal}
                        pricing={pricing}
                        submittedByMe={latestSubmittedBySupplier}
                        onAccept={proposalActing ? null : () => acceptCounter(latestProposal)}
                        onReject={proposalActing ? null : () => setDeclineTarget(latestProposal)}
                        onCounter={proposalActing ? null : () => openCounter(latestProposal)}
                      />
                      <ConfirmDialog
                        open={!!declineTarget && declineTarget.proposal_id === latestProposal?.proposal_id}
                        title="Decline this offer?"
                        confirmLabel="Decline"
                        tone="danger"
                        onCancel={() => setDeclineTarget(null)}
                        onConfirm={() => { const p = declineTarget; setDeclineTarget(null); rejectProposal(p); }}
                      >
                        <p>Declining ends this negotiation for good. A new proposal would have to be started to continue.</p>
                      </ConfirmDialog>
                      </>
                    )}
                  </div>
                );
                if (item.type === "history") return (
                  <div key={item.key} data-chat-entry={item.key}><ProposalHistoryLine {...item.history} /></div>
                );
                const msg = item.data;
                const isMine = msg.sender_id === user.id;
                const previousItem = threadItems[index - 1];
                const showDateSep = !previousItem ||
                  new Date(msg.sent_at).toDateString() !== previousItem.date.toDateString();

                let messageEl;

                if (msg.message_type === "Contract Form" && msg.message_text?.startsWith("CONTRACT_CARD:")) {
                  try {
                    const cardData = JSON.parse(msg.message_text.replace("CONTRACT_CARD:", ""));
                    const contractRow = cardData.contract_id
                      ? contracts.find(c => c.contract_id === cardData.contract_id)
                      : contracts.find(c => c.contract_number === cardData.contract_number);
                    const isSigned = contractRow?.status === "Active" || contractRow?.status === "Completed" || contractRow?.status === "Breached";
                    const isPendingOwnerReview = contractRow?.status === "Pending Owner Review";
                    const supplierAlreadySigned = isSigned || isPendingOwnerReview;
                    const resolvedId = cardData.contract_id ?? contractRow?.contract_id;
                    const viewPath = contractRow?.contract_document_url ?? cardData.document_path;
                    messageEl = (
                      <ContractCard
                        contractData={cardData}
                        signed={isSigned}
                        pendingOwnerReview={isPendingOwnerReview}
                        isAiGenerated={msg.is_ai_generated}
                        onReviewSign={!supplierAlreadySigned && resolvedId ? () => setSignContract({
                          contract_id:     resolvedId,
                          contract_number: cardData.contract_number,
                          price_per_kg:    cardData.price_per_kg,
                          contracted_tons: cardData.contracted_tons,
                          due_date:        cardData.due_date ?? contractRow?.due_date,
                          document_path:   cardData.document_path ?? contractRow?.contract_document_url,
                          contract_hash:   contractRow?.contract_hash,
                        }) : null}
                        onView={supplierAlreadySigned && viewPath ? () => setViewContract({
                          contractId: resolvedId,
                          contractNumber: cardData.contract_number,
                          documentPath: viewPath,
                        }) : null}
                      />
                    );
                  } catch { /* fall through */ }
                }

                if (!messageEl && msg.message_type === "Contract Form") {
                  messageEl = (
                    <div className="flex justify-center px-4">
                      <p className="text-[#2d5a27] text-xs italic text-center max-w-xs">{msg.message_text}</p>
                    </div>
                  );
                }

                if (!messageEl && msg.message_text?.startsWith("MC_TABLE:")) {
                  try {
                    const { intro, specific, fullTable } = JSON.parse(msg.message_text.replace("MC_TABLE:", ""));
                    messageEl = (
                      <div className="flex flex-col items-start px-1 sm:px-4">
                        {msg.is_ai_generated && <AiBadge className="mb-1" />}
                        <div className="rounded-2xl rounded-bl-sm border border-[#e8e0d0] bg-white px-4 py-3 text-[#3d2b1f] shadow-sm">
                          <MoistureContentTable intro={intro} specific={specific} fullTable={fullTable} />
                        </div>
                      </div>
                    );
                  } catch { /* fall through */ }
                }

                if (!messageEl) {
                  messageEl = (
                    <div className={`flex flex-col px-1 sm:px-4 ${isMine ? "items-end" : "items-start"}`}>
                      {!isMine && msg.is_ai_generated && <AiBadge className="mb-1" />}
                      <div className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed sm:max-w-[65%] ${
                        isMine
                          ? "bg-[#2d5a27] text-white rounded-br-sm"
                          : "bg-white text-[#3d2b1f] rounded-bl-sm shadow-sm border border-[#e8e0d0]"
                      }`}>
                        {formatMessageText(msg.message_text)}
                        <p className={`text-[10px] mt-1 text-right flex items-center justify-end gap-1 ${isMine ? "text-white/60" : "text-[#b09a7a]"}`}>
                          {new Date(msg.sent_at).toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" })}
                          {isMine && <LuCheckCheck className="w-3 h-3" />}
                        </p>
                      </div>
                    </div>
                  );
                }

                return (
                  <Fragment key={msg.message_id}>
                    {showDateSep && (
                      <div className="flex justify-center my-3 px-4">
                        <span className="text-[10px] text-[#b09a7a] bg-[#f5f0e8] px-3 py-1 rounded-full font-medium">
                          {fmtMsgDate(msg.sent_at)}
                        </span>
                      </div>
                    )}
                    <div data-chat-entry={`message:${msg.message_id}`}>{messageEl}</div>
                  </Fragment>
                );
              })}


              <div data-chat-typing className="grid grid-cols-2 px-1 sm:px-4">
                {["left", "right"].map(side => {
                  const humans = typingPeople.filter(person => (person.sender_id === user.id ? "right" : "left") === side);
                  const assistants = thinkingAssistants.filter(person => (person.sender_id === user.id ? "right" : "left") === side);
                  const namedHumans = humans.map(person => ({ ...person, name: person.sender_id === currentConv?.business_owner_id
                    ? [currentConv.business_owner?.first_name, currentConv.business_owner?.last_name].filter(Boolean).join(" ") || person.name
                    : person.name }));
                  return <div key={side} className="min-w-0">
                    <TypingIndicator side={side} active={!!humans.length}
                      label={chatActivityLabel(namedHumans, [])} variant="human"
                      bubbleClassName={side === "right" ? "bg-[#2d5a27] text-white rounded-br-sm"
                        : "bg-white text-[#3d2b1f] rounded-bl-sm shadow-sm border border-[#e8e0d0]"} />
                    <TypingIndicator side={side} active={!!assistants.length}
                    label={chatActivityLabel([], assistants)} variant={assistants.length ? "ai" : "human"}
                    bubbleClassName={side === "right" ? "bg-[#2d5a27] text-white rounded-br-sm"
                      : "bg-white text-[#3d2b1f] rounded-bl-sm shadow-sm border border-[#e8e0d0]"} />
                  </div>;
                })}
              </div>
              <div ref={bottomRef} data-chat-end aria-hidden="true" />
              </div>
            </div>

            {/* Action chips */}
            {currentConv && (
              <div className="flex shrink-0 gap-2 overflow-x-auto border-t border-[#E7DCC9] bg-[#FFFEFB] px-3 pb-0.5 pt-2 no-scrollbar">
                  <button type="button" onClick={openPropose} disabled={!canPropose} title={proposalDisabledReason}
                    className="flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-[#17682D] px-4 py-1.5 text-[10px] font-semibold text-white transition-all hover:bg-[#105523] disabled:opacity-50 disabled:cursor-not-allowed">
                    <LuCoins className="w-3.5 h-3.5" /> Propose Price
                  </button>
                {SUPPLIER_QUICK_SUGGESTIONS.map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => { setText(suggestion); activity.inputChanged(suggestion); }}
                    className="shrink-0 whitespace-nowrap rounded-full border border-[#E8DCC8] bg-[#FDF7E7] px-3 py-1.5 text-[10px] font-medium text-[#5D4037] transition-colors hover:bg-[#F5EFEB]">
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            {/* Message input — always available when a conversation exists */}
            {currentConv && (
              <form onSubmit={sendMessage} className="mx-3 mb-3 mt-2 flex shrink-0 items-center gap-3 rounded-full bg-[#EDE3D1] px-4 py-2.5">
                <input type="text" value={text} onChange={e => { setText(e.target.value); activity.inputChanged(e.target.value); }}
                  onBlur={activity.stopTyping}
                  placeholder="Message NERC Copra Trading…"
                  maxLength={MAX_MESSAGE_LENGTH}
                  className="min-w-0 flex-1 border-0 bg-transparent text-sm text-[#3d2b1f] placeholder-[#A18D82] focus:outline-none" />
                <button type="submit" disabled={!text.trim() || sending}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#17682D] text-white transition-all hover:bg-[#105523] disabled:opacity-50">
                  <LuSend className="w-4 h-4" />
                </button>
              </form>
            )}
          </>
        )}
      </div>

      {/* ── RIGHT PANEL (desktop only) ────────────────────────────────────── */}
      <div className="hidden xl:flex w-full shrink-0 flex-col overflow-y-auto rounded-[18px] border border-[#E4D5BD] bg-[#FFFEFB] shadow-[0_1px_2px_rgba(93,64,55,0.04)] xl:w-[300px]">
        {!conversationId ? (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-[#c5b9a8] text-xs text-center px-4">Select a conversation to see details</p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* NERC avatar + name */}
            <div className="flex flex-col items-center border-b border-[#E7DCC9] px-5 pb-7 pt-12 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#35AB50] text-sm font-bold text-white">N</div>
              <p className="font-bold text-[#3d2b1f] text-sm">NERC Copra Trading</p>
              <p className="text-[#8b7355] text-[11px] mt-0.5">Kumalarang, Zamboanga del Sur</p>
            </div>

            {/* Pending contract review shortcut */}
            {pendingContractRow && (
              <button
                onClick={() => setSignContract({
                  contract_id:     pendingContractRow.contract_id,
                  contract_number: pendingContractRow.contract_number,
                  price_per_kg:    pendingContractRow.negotiated_price_per_kg,
                  contracted_tons: pendingContractRow.contracted_tons,
                  due_date:        pendingContractRow.due_date,
                  document_path:   pendingContractRow.contract_document_url,
                  contract_hash:   pendingContractRow.contract_hash,
                })}
                className="mx-auto block w-[calc(100%-2.5rem)] rounded-[9px] bg-[#17682D] py-2.5 text-center text-xs font-bold text-white transition-all hover:bg-[#105523]"
              >
                Review & Sign Contract
              </button>
            )}

            {/* Negotiation summary */}
            <div className="px-5">
              <p className="mb-3 text-xs font-semibold uppercase text-[#6B4A40]">Negotiation Summary</p>
              <div className="space-y-3.5 rounded-xl bg-[#FAF5EC] p-4">
                <div className="flex justify-between text-xs">
                  <span className="text-[#8b7355]">Proposed volume</span>
                  <span className="font-semibold text-[#3d2b1f]">{acceptedProposal ? `${acceptedProposal.proposed_volume_tons} tons` : "—"}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#8b7355]">Agreed price</span>
                  <span className="font-semibold text-[#3d2b1f]">{acceptedProposal ? `₱${Number(acceptedProposal.proposed_price_per_kg).toFixed(2)}` : "—"}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#8b7355]">Contracts sent</span>
                  <span className="font-semibold text-[#3d2b1f]">{contracts.length}</span>
                </div>
              </div>
            </div>

            {/* Contracts */}
            <div className="px-5 pb-5">
              <p className="mb-3 text-xs font-semibold uppercase text-[#6B4A40]">Signed Contracts</p>
              {contracts.length === 0 ? (
                <div className="rounded-xl bg-[#FAF5EC] p-3 text-[11px] leading-relaxed text-[#8b7355]">
                  No contracts yet. Agree on price and volume, then send one.
                </div>
              ) : (
                <div className="space-y-2">
                  {contracts.map(c => (
                    <div key={c.contract_id} className="rounded-xl border border-[#EEE4D4] bg-[#FAF5EC] p-3">
                      <p className="font-semibold text-[#3d2b1f] text-[11px]">{c.contract_number}</p>
                      <div className="flex items-center justify-between mt-1">
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                          c.status === "Active" ? "bg-[#e8f0e5] text-[#2d5a27]" :
                          c.status === "Completed" ? "bg-emerald-50 text-emerald-700" :
                          c.status === "Breached" ? "bg-red-50 text-red-600" :
                          "bg-amber-50 text-amber-700"
                        }`}>{c.status}</span>
                        {c.status === "Pending" && c.contract_hash && (
                          <button
                            onClick={() => setSignContract({
                              contract_id:     c.contract_id,
                              contract_number: c.contract_number,
                              price_per_kg:    c.negotiated_price_per_kg,
                              contracted_tons: c.contracted_tons,
                              due_date:        c.due_date,
                              document_path:   c.contract_document_url,
                              contract_hash:   c.contract_hash,
                            })}
                            className="text-[10px] text-[#2d5a27] font-semibold hover:underline"
                          >
                            Review & Sign
                          </button>
                        )}
                        {c.contract_document_url && c.status !== "Pending" && (
                          <button
                            type="button"
                            onClick={() => setViewContract({
                              contractId: c.contract_id,
                              contractNumber: c.contract_number,
                              documentPath: c.contract_document_url,
                            })}
                            className="text-[10px] font-semibold text-[#2d5a27] hover:underline"
                          >
                            View
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      </div>

      {/* Propose Price Modal */}
      {pricing.canSubmitProposal && showProposeModal && currentConv && createPortal(
        <ProposePriceModal
          conversationId={conversationId}
          userId={user.id}
          supplierId={user.id}
          onClose={clearProposalModal}
          onSubmitted={async (msg) => {
            clearProposalModal();
            await supabase.from("messages").insert({ conversation_id: conversationId, sender_id: user.id, message_type: "Contract Form", message_text: msg });
            // Notify BO
            await supabase.from("notifications").insert({
              user_id: currentConv.business_owner_id, notification_type: "New Proposal",
              message: `${profile?.first_name ?? "Supplier"} submitted a new price proposal.`,
              related_entity_type: "conversations", related_entity_id: conversationId,
            });
            await loadChat(conversationId);
          }}
        />, document.body
      )}

      {/* Counteroffer Modal */}
      {pricing.canCounter && counterModal !== null && counterModal !== undefined && currentConv && createPortal(
        <ProposePriceModal
          conversationId={conversationId}
          userId={user.id}
          supplierId={user.id}
          isCounter
          supersedesId={counterModal?.proposal_id}
          initialPrice={counterModal?.proposed_price_per_kg}
          initialVolume={counterModal?.proposed_volume_tons}
          onClose={clearProposalModal}
          onSubmitted={async (msg) => {
            if (counterModal) {
              await supabase.from("proposal_forms").update({ proposal_status: "Modified" }).eq("proposal_id", counterModal.proposal_id);
            }
            await supabase.from("messages").insert({ conversation_id: conversationId, sender_id: user.id, message_type: "Contract Form", message_text: msg });
            await supabase.from("notifications").insert({
              user_id: currentConv.business_owner_id, notification_type: "Counteroffer",
              message: `${profile?.first_name ?? "Supplier"} sent a counteroffer.`,
              related_entity_type: "conversations", related_entity_id: conversationId,
            });
            clearProposalModal();
            await supabase.from("proposal_forms").select("*").eq("conversation_id", conversationId).order("submitted_at", { ascending: true }).then(({ data }) => setProposals(data ?? []));
          }}
        />, document.body
      )}

      {/* Sign Contract Modal */}
      {signContract && createPortal(
        <SupplierContractReviewModal
          contract={signContract}
          onClose={() => setSignContract(null)}
          onSigned={async (result) => {
            const signedContract = signContract;
            setSignContract(null);
            setViewContract({
              contractId: signedContract.contract_id,
              contractNumber: signedContract.contract_number,
              documentPath: result?.contract_document_path ?? signedContract.document_path,
            });
            await loadChat(conversationId);
          }}
        />, document.body
      )}

      {viewContract && createPortal(
        <ContractDocumentModal
          contractId={viewContract.contractId}
          contractNumber={viewContract.contractNumber}
          documentPath={viewContract.documentPath}
          onClose={() => setViewContract(null)}
        />, document.body
      )}

      {/* NERC profile sheet — mirrors the desktop right panel */}
      {profileOpen && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/30 backdrop-blur-sm"
          onClick={() => setProfileOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-[28px] bg-[#FAF6EE] max-h-[85vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="h-1 w-10 rounded-full bg-[#d4c9b8]" />
            </div>
            {/* Close */}
            <div className="flex justify-end px-5 pt-1">
              <button onClick={() => setProfileOpen(false)} className="text-[#8b7355] hover:text-[#3d2b1f]">
                <LuX className="w-5 h-5" />
              </button>
            </div>

            {/* NERC avatar + name + address */}
            <div className="flex flex-col items-center px-6 pb-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#35AB50] text-lg font-bold text-white mb-4">N</div>
              <p className="text-xl font-extrabold text-[#3d2b1f] leading-snug">NERC Copra Trading</p>
              <p className="text-sm text-[#8b7355] mt-1">Kumalarang, Zamboanga del Sur</p>
            </div>

            {/* Review & Sign shortcut */}
            {pendingContractRow && (
              <div className="px-5 pb-4">
                <button
                  onClick={() => {
                    setSignContract({
                      contract_id:     pendingContractRow.contract_id,
                      contract_number: pendingContractRow.contract_number,
                      price_per_kg:    pendingContractRow.negotiated_price_per_kg,
                      contracted_tons: pendingContractRow.contracted_tons,
                      due_date:        pendingContractRow.due_date,
                      document_path:   pendingContractRow.contract_document_url,
                      contract_hash:   pendingContractRow.contract_hash,
                    });
                    setProfileOpen(false);
                  }}
                  className="w-full rounded-[9px] bg-[#17682D] py-2.5 text-center text-xs font-bold text-white transition-all hover:bg-[#105523]"
                >
                  Review & Sign Contract
                </button>
              </div>
            )}

            <div className="border-t border-[#e4d5bd] mx-5" />

            {/* Negotiation Summary */}
            <div className="px-5 py-5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#8b7355] mb-3">Negotiation Summary</p>
              <div className="rounded-2xl bg-white border border-[#e4d5bd] divide-y divide-[#e4d5bd] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-[#5c4a32]">Proposed volume</span>
                  <span className="text-sm font-bold text-[#3d2b1f]">
                    {acceptedProposal ? `${acceptedProposal.proposed_volume_tons} tons` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-[#5c4a32]">Agreed price</span>
                  <span className="text-sm font-bold text-[#3d2b1f]">
                    {acceptedProposal ? `₱${Number(acceptedProposal.proposed_price_per_kg).toFixed(2)}` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-[#5c4a32]">Contracts sent</span>
                  <span className="text-sm font-bold text-[#3d2b1f]">{contracts.length}</span>
                </div>
              </div>
            </div>

            {/* Signed Contracts */}
            <div className="px-5 pb-8">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#8b7355] mb-3">Signed Contracts</p>
              {contracts.length === 0 ? (
                <div className="rounded-xl bg-white border border-[#e4d5bd] p-3 text-[11px] text-[#8b7355]">
                  No contracts yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {contracts.map(c => (
                    <div key={c.contract_id} className="flex items-center justify-between rounded-xl bg-white border border-[#e4d5bd] px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-[#3d2b1f]">{c.contract_number}</p>
                        <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full mt-1 ${
                          c.status === "Active" ? "bg-[#e8f0e5] text-[#2d5a27]"
                          : c.status === "Completed" ? "bg-emerald-50 text-emerald-700"
                          : c.status === "Breached" ? "bg-red-50 text-red-600"
                          : "bg-amber-50 text-amber-700"
                        }`}>{c.status}</span>
                      </div>
                      {c.status === "Pending" && c.contract_hash && (
                        <button
                          onClick={() => {
                            setSignContract({
                              contract_id: c.contract_id, contract_number: c.contract_number,
                              price_per_kg: c.negotiated_price_per_kg, contracted_tons: c.contracted_tons,
                              due_date: c.due_date, document_path: c.contract_document_url, contract_hash: c.contract_hash,
                            });
                            setProfileOpen(false);
                          }}
                          className="text-[11px] font-semibold text-[#2d5a27] hover:underline"
                        >Review & Sign</button>
                      )}
                      {c.contract_document_url && c.status !== "Pending" && (
                        <button
                          onClick={() => {
                            setViewContract({ contractId: c.contract_id, contractNumber: c.contract_number, documentPath: c.contract_document_url });
                            setProfileOpen(false);
                          }}
                          className="text-[11px] font-semibold text-[#2d5a27] hover:underline"
                        >View</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
