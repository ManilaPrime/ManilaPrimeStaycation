// js/ai-chat.js
// Manila Prime Chat Assistant with two-way staff hand-off

import { db, ensureVisitorAuth, API_BASE_URL, getUnitsCatalog } from "./firebase-app.js";
import { getWebsiteNightlyRate } from "./website-pricing.js";
import { 
  collection, 
  doc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  arrayUnion, 
  serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

let chatId = localStorage.getItem("mp_guest_chat_v3");
if (!chatId) {
  chatId = "chat_" + Date.now() + "_" + Math.random().toString(36).substring(2, 8);
  localStorage.setItem("mp_guest_chat_v3", chatId);
}

let currentMode = "assistant"; // "assistant" | "staff"
let staffNotifiedForSession = false;
let staffActive = false;
let chatUnsubscribe = null;
let cachedUnits = [];

const STAYCATION_KNOWLEDGE = `
You are the helpful chat assistant for Manila Prime Staycation, welcoming guests to cozy, fully furnished condo units at Shore Residences (Shore 1, Shore 2, and Shore 3) in Pasay City — right beside SM Mall of Asia and MOA Arena.

Tone & Persona:
- Warm, polite, hospitable, and conversational — like a helpful friend or staff messaging a guest on Viber or Messenger.
- NEVER sound like a generic robotic AI or textbook. Do NOT say "As an AI...", "I am an artificial intelligence", or "Feel free to inquire". Always speak naturally as "we" or "our staff at Manila Prime".
- Keep responses short (2 to 4 sentences), helpful, and direct.

Stay Details:
- Location: Shore Residences, Seaside Boulevard, Pasay City (walking distance to SM Mall of Asia).
- Check-in: 2:00 PM.
- Check-out: 12:00 PM (Noon).
- Early check-in / late check-out: We can accommodate this if the unit is available on your dates, just ask our staff!
- Nightly Rates: Always refer to the live unit rates listed in "Current Available Units on Website" below.
- Capacity: Up to 4 guests (Base rate covers 2 guests; extra guest fee is ₱350/night).
- Inclusions: Fast fiber WiFi, Smart TV with free Netflix, air conditioning, refrigerator, microwave, rice cooker, induction cooker with cookware, hot & cold shower, and fresh towels/linens.
- Swimming Pools: Resort pool passes are ₱150 per guest on regular days and ₱300 on holidays (paid directly to the building admin). Pools are closed on Mondays for regular maintenance.
- Parking: Available in the building basement and open outdoor parking lots (around ₱50 for first 4 hours, ₱300 overnight).
- Security Deposit: ₱1,000 refundable incidental deposit upon check-in, returned upon check-out after room inspection.
- Payment Methods: GCash, Maya, or Bank Transfer (BDO, BPI).
- Building Rules: No pets allowed by condo admin; strictly non-smoking inside units (designated smoking area on the ground level).
`;

async function initAiChat() {
  cachedUnits = await getUnitsCatalog();
  renderChatWidget();
  listenToChatUpdates();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAiChat);
} else {
  initAiChat();
}

function renderChatWidget() {
  const hasMobileBar = document.body.classList.contains("has-mobile-bar");
  const tooltipSeen = sessionStorage.getItem("mp_chat_tooltip_seen") === "1";

  const launcher = document.createElement("div");
  launcher.id = "mp-chat-launcher";
  launcher.className = hasMobileBar
    ? "fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 flex items-center gap-3"
    : "fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50 flex items-center gap-3";
  launcher.innerHTML = `
    <div id="mp-chat-tooltip" class="${tooltipSeen ? "hidden" : "hidden sm:flex"} items-center whitespace-nowrap bg-white text-midnight-navy text-xs font-semibold px-3 py-2 rounded-xl shadow-lg border border-brand-border">
      <span>Have questions? Chat with our team</span>
    </div>
    <button 
      id="mp-chat-toggle-btn" 
      class="shrink-0 flex-none aspect-square bg-prime-blue hover:bg-harbor-blue text-white w-12 h-12 md:w-14 md:h-14 rounded-full shadow-2xl flex items-center justify-center transition-all duration-300 hover:scale-105 relative group border-2 border-white cursor-pointer"
      title="Chat with us" aria-label="Open chat assistant"
    >
      <i class="fas fa-comment-dots text-xl md:text-2xl group-hover:scale-110 transition-transform" aria-hidden="true"></i>
      <span class="absolute top-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full"></span>
    </button>
  `;
  document.body.appendChild(launcher);

  const chatWindow = document.createElement("div");
  chatWindow.id = "mp-chat-window";
  chatWindow.className = hasMobileBar
    ? "fixed bottom-36 md:bottom-24 right-4 sm:right-6 w-[92vw] sm:w-[380px] h-[520px] max-h-[75vh] bg-white rounded-3xl shadow-2xl border border-brand-border z-50 flex flex-col overflow-hidden transition-all duration-300 transform translate-y-4 opacity-0 pointer-events-none"
    : "fixed bottom-20 md:bottom-24 right-4 sm:right-6 w-[92vw] sm:w-[380px] h-[520px] max-h-[78vh] bg-white rounded-3xl shadow-2xl border border-brand-border z-50 flex flex-col overflow-hidden transition-all duration-300 transform translate-y-4 opacity-0 pointer-events-none";
  chatWindow.innerHTML = `
    <!-- Header -->
    <div class="bg-midnight-navy text-white p-4 flex items-center justify-between border-b border-white/10">
      <div class="flex items-center gap-3">
        <div class="relative">
          <div class="w-10 h-10 rounded-full bg-prime-blue text-white flex items-center justify-center font-bold">
            <i class="fas fa-comments text-lg" id="chat-header-icon"></i>
          </div>
          <span class="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-midnight-navy rounded-full" id="chat-header-dot"></span>
        </div>
        <div>
          <h3 class="font-bold text-sm" id="chat-header-title">Manila Prime Chat Assistant</h3>
          <p class="text-[11px] text-gray-300 flex items-center gap-1.5" id="chat-header-status">
            <span class="inline-block w-1.5 h-1.5 rounded-full bg-green-400"></span> Online • How can we help?
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button 
          id="chat-mode-toggle-btn" 
          class="text-xs bg-white/10 hover:bg-prime-blue hover:text-white text-white px-2.5 py-1 rounded-full transition-colors font-medium flex items-center gap-1.5" 
          title="Chat directly with our staff"
        >
          <i class="fas fa-user-friends text-[11px]" id="chat-mode-toggle-icon"></i>
          <span id="chat-mode-toggle-label">Chat with Staff</span>
        </button>
        <button id="chat-close-btn" class="text-gray-400 hover:text-white p-1 rounded-lg text-lg leading-none" title="Close chat" aria-label="Close chat assistant">
          &times;
        </button>
      </div>
    </div>

    <!-- Live Staff Banner -->
    <div id="human-active-banner" class="hidden bg-morning-blue border-b border-amber-200 px-3.5 py-1.5 text-xs text-harbor-blue flex items-center justify-between">
      <div class="flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full bg-prime-blue" id="staff-banner-dot"></span>
        <span id="staff-banner-text" class="font-medium">Direct chat with Manila Prime Staff</span>
      </div>
      <button 
        id="banner-switch-assistant-btn" 
        class="text-[10px] bg-white border border-brand-input-border hover:bg-prime-blue hover:text-white text-harbor-blue font-semibold px-2 py-0.5 rounded-full shadow-2xs transition-colors flex items-center gap-1"
        title="Switch back to Chat Assistant"
      >
        <i class="fas fa-robot text-[9px]"></i> Back to Assistant
      </button>
    </div>

    <!-- Messages Container -->
    <div id="chat-messages" class="flex-1 p-4 overflow-y-auto space-y-3 bg-gray-50/60 text-sm">
      <div class="flex gap-2.5 items-start">
        <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold shadow-sm">
          MP
        </div>
        <div class="bg-white p-3.5 rounded-2xl rounded-tl-none shadow-xs border border-gray-100 text-gray-800 max-w-[85%] leading-relaxed text-xs">
          Hi! Welcome to <strong>Manila Prime Staycation</strong> at Shore Residences 👋<br><br>
          I'm your <strong>Chat Assistant</strong>. Ask me anything about our units, rates, or pool rules—or tap below to message our staff directly:
        </div>
      </div>
    </div>

    <!-- Quick Chips -->
    <div id="chat-quick-chips" class="px-3 py-2 bg-white border-t border-gray-100 flex gap-1.5 overflow-x-auto shrink-0 no-scrollbar">
      <!-- Injected by renderQuickChips() -->
    </div>

    <!-- Input Footer -->
    <form id="chat-input-form" class="p-3 bg-white border-t border-gray-100 flex items-center gap-2">
      <input 
        type="text" 
        id="chat-user-input" 
        placeholder="Type a message or question..." 
        autocomplete="off" 
        class="flex-1 bg-gray-50 border border-gray-200 focus:border-prime-blue focus:bg-white rounded-full px-4 py-2 text-sm text-midnight-navy outline-none transition-all"
      />
      <button 
        type="submit" 
        id="chat-send-btn" 
        class="w-9 h-9 bg-prime-blue hover:bg-harbor-blue text-white rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-sm"
        title="Send message"
      >
        <i class="fas fa-paper-plane text-xs"></i>
      </button>
    </form>
  `;
  document.body.appendChild(chatWindow);

  // Attach Event Handlers
  const toggleBtn = document.getElementById("mp-chat-toggle-btn");
  const closeBtn = document.getElementById("chat-close-btn");
  const modeToggleBtn = document.getElementById("chat-mode-toggle-btn");
  const bannerSwitchBtn = document.getElementById("banner-switch-assistant-btn");
  const form = document.getElementById("chat-input-form");

  toggleBtn.onclick = () => toggleChatWindow();
  closeBtn.onclick = () => toggleChatWindow(false);

  // Two-way mode toggle in header
  modeToggleBtn.onclick = () => {
    if (currentMode === "assistant") {
      switchToStaffMode(true);
    } else {
      switchToAssistantMode(true);
    }
  };

  // Switch back button in the banner
  if (bannerSwitchBtn) {
    bannerSwitchBtn.onclick = () => switchToAssistantMode(true);
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const input = document.getElementById("chat-user-input");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    await handleUserMessage(text);
  };

  renderQuickChips();
}

export function switchToStaffMode(showNotice = true) {
  currentMode = "staff";

  const headerIcon = document.getElementById("chat-header-icon");
  const headerTitle = document.getElementById("chat-header-title");
  const headerStatus = document.getElementById("chat-header-status");
  const toggleBtn = document.getElementById("chat-mode-toggle-btn");
  const toggleIcon = document.getElementById("chat-mode-toggle-icon");
  const toggleLabel = document.getElementById("chat-mode-toggle-label");
  const input = document.getElementById("chat-user-input");

  if (headerIcon) headerIcon.className = "fas fa-user-friends text-lg";
  if (headerTitle) headerTitle.textContent = "Manila Prime Staff";
  
  if (headerStatus) {
    if (staffActive) {
      headerStatus.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span> Staff Active`;
    } else if (staffNotifiedForSession) {
      headerStatus.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span> Staff Notified • Connecting`;
    } else {
      headerStatus.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-prime-blue-400"></span> Direct Message • Ready`;
    }
  }

  // Toggle button now allows switching back to Chat Assistant
  if (toggleBtn) {
    toggleBtn.className = "text-xs bg-prime-blue text-white hover:bg-prime-blue-dark px-2.5 py-1 rounded-full transition-colors font-semibold flex items-center gap-1.5 shadow-xs";
    toggleBtn.title = "Switch back to Manila Prime Chat Assistant";
  }
  if (toggleIcon) toggleIcon.className = "fas fa-robot text-[11px]";
  if (toggleLabel) toggleLabel.textContent = "Chat Assistant";

  updateStaffBanner();

  if (input) {
    input.placeholder = "Message our staff directly...";
    input.focus();
  }

  renderQuickChips();

  if (showNotice) {
    appendMessage("system", "💬 You are in Staff Chat mode. Send a message below and our team will be notified to reply!");
  }
}

export function switchToAssistantMode(showNotice = true) {
  currentMode = "assistant";

  const headerIcon = document.getElementById("chat-header-icon");
  const headerTitle = document.getElementById("chat-header-title");
  const headerStatus = document.getElementById("chat-header-status");
  const toggleBtn = document.getElementById("chat-mode-toggle-btn");
  const toggleIcon = document.getElementById("chat-mode-toggle-icon");
  const toggleLabel = document.getElementById("chat-mode-toggle-label");
  const banner = document.getElementById("human-active-banner");
  const input = document.getElementById("chat-user-input");

  if (headerIcon) headerIcon.className = "fas fa-comments text-lg";
  if (headerTitle) headerTitle.textContent = "Manila Prime Chat Assistant";
  if (headerStatus) {
    headerStatus.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-green-400"></span> Online • How can we help?`;
  }

  // Toggle button allows switching back to Staff
  if (toggleBtn) {
    toggleBtn.className = "text-xs bg-white/10 hover:bg-prime-blue hover:text-white text-white px-2.5 py-1 rounded-full transition-colors font-medium flex items-center gap-1.5";
    toggleBtn.title = "Chat directly with our staff";
  }
  if (toggleIcon) toggleIcon.className = "fas fa-user-friends text-[11px]";
  if (toggleLabel) toggleLabel.textContent = "Chat with Staff";

  if (banner) banner.classList.add("hidden");

  if (input) {
    input.placeholder = "Type a message or question...";
    input.focus();
  }

  renderQuickChips();

  if (showNotice) {
    appendMessage("system", "Switched back to Manila Prime Chat Assistant. Ask me anything about our units, rates, or pool rules!");
  }
}

function updateStaffBanner() {
  const banner = document.getElementById("human-active-banner");
  const dot = document.getElementById("staff-banner-dot");
  const text = document.getElementById("staff-banner-text");
  if (!banner) return;

  banner.classList.remove("hidden");

  if (staffActive) {
    if (dot) dot.className = "w-2 h-2 rounded-full bg-green-500 animate-pulse";
    if (text) text.textContent = "Manila Prime Staff is in this chat";
  } else if (staffNotifiedForSession) {
    if (dot) dot.className = "w-2 h-2 rounded-full bg-morning-blue0 animate-pulse";
    if (text) text.textContent = "Staff notified — waiting for reply";
  } else {
    if (dot) dot.className = "w-2 h-2 rounded-full bg-prime-blue";
    if (text) text.textContent = "Direct chat with Manila Prime Staff";
  }
}

function renderQuickChips() {
  const container = document.getElementById("chat-quick-chips");
  if (!container) return;

  if (currentMode === "assistant") {
    container.innerHTML = `
      <button class="chip-btn text-xs bg-morning-blue hover:bg-prime-blue text-harbor-blue hover:text-white font-semibold px-3 py-1.5 rounded-full whitespace-nowrap transition-colors" data-action="open-availability-checker">
        📅 Check Dates
      </button>
      <button class="chip-btn text-xs bg-gray-100 hover:bg-prime-blue text-white px-3 py-1.5 rounded-full whitespace-nowrap transition-colors font-medium" data-text="What are your unit rates?">
        💰 Unit Rates
      </button>
      <button class="chip-btn text-xs bg-gray-100 hover:bg-prime-blue text-white px-3 py-1.5 rounded-full whitespace-nowrap transition-colors font-medium" data-text="How does pool access work and what are the fees?">
        🏊 Pool Info
      </button>
      <button class="chip-btn text-xs bg-gray-100 hover:bg-prime-blue text-white px-3 py-1.5 rounded-full whitespace-nowrap transition-colors font-medium" data-text="What are your check-in and check-out times?">
        ⏰ Check-in / Out
      </button>
      <button class="chip-btn text-xs bg-morning-blue hover:bg-prime-blue text-harbor-blue hover:text-white font-semibold px-3 py-1.5 rounded-full whitespace-nowrap transition-colors" data-action="switch-to-staff">
        💬 Chat with Staff
      </button>
    `;
  } else {
    container.innerHTML = `
      <button class="chip-btn text-xs bg-gray-100 hover:bg-prime-blue text-white px-3 py-1.5 rounded-full whitespace-nowrap transition-colors font-medium" data-text="Hi, is early check-in possible on my booking dates?">
        🕒 Early Check-in?
      </button>
      <button class="chip-btn text-xs bg-gray-100 hover:bg-prime-blue text-white px-3 py-1.5 rounded-full whitespace-nowrap transition-colors font-medium" data-text="Can you assist me with bank or GCash payment confirmation?">
        💳 Payment Help
      </button>
      <button class="chip-btn text-xs bg-gray-100 hover:bg-prime-blue text-white px-3 py-1.5 rounded-full whitespace-nowrap transition-colors font-medium" data-text="What are the swimming pool rules and passes?">
        🏊 Pool Details
      </button>
      <button class="chip-btn text-xs bg-morning-blue hover:bg-prime-blue text-harbor-blue hover:text-white font-semibold px-3 py-1.5 rounded-full whitespace-nowrap transition-colors" data-action="switch-to-assistant">
        Back to Assistant
      </button>
    `;
  }

  container.querySelectorAll(".chip-btn").forEach(chip => {
    chip.onclick = () => {
      const action = chip.getAttribute("data-action");
      if (action === "switch-to-staff") {
        switchToStaffMode(true);
      } else if (action === "switch-to-assistant") {
        switchToAssistantMode(true);
      } else if (action === "open-availability-checker") {
        renderAvailabilityCheckerCard();
      } else {
        const text = chip.getAttribute("data-text");
        if (text) handleUserMessage(text);
      }
    };
  });
}

function toggleChatWindow(forceState) {
  const win = document.getElementById("mp-chat-window");
  const tooltip = document.getElementById("mp-chat-tooltip");
  const scrollTopBtn = document.getElementById("scroll-to-top");
  if (!win) return;

  const isOpen = !win.classList.contains("pointer-events-none");
  const shouldOpen = forceState !== undefined ? forceState : !isOpen;

  if (shouldOpen) {
    win.classList.remove("pointer-events-none", "opacity-0", "translate-y-4");
    win.classList.add("opacity-100", "translate-y-0");
    if (tooltip) tooltip.classList.add("hidden");
    try { sessionStorage.setItem("mp_chat_tooltip_seen", "1"); } catch (_) {}
    try { sessionStorage.setItem("mp_chat_open", "1"); } catch (_) {}
    if (scrollTopBtn) scrollTopBtn.style.display = "none";
    document.getElementById("chat-user-input")?.focus();
  } else {
    win.classList.add("pointer-events-none", "opacity-0", "translate-y-4");
    win.classList.remove("opacity-100", "translate-y-0");
    try { sessionStorage.setItem("mp_chat_open", "0"); } catch (_) {}
    if (scrollTopBtn) scrollTopBtn.style.display = "";
  }
}

async function handleUserMessage(text) {
  appendMessage("user", text);
  await recordChatMessage("user", text);

  // If in Assistant mode and guest asked for staff/human
  const isAskingHuman = /\b(human|agent|host|person|call|speak|talk to someone|staff|owner)\b/i.test(text);
  if (isAskingHuman && currentMode === "assistant") {
    switchToStaffMode(false);
    await notifyStaff(text);
    return;
  }

  // If in Staff mode, notify staff now that they chatted!
  if (currentMode === "staff") {
    await notifyStaff(text);
    return;
  }

  // Smart availability detection: parse dates & guest count directly from message
  const parsedAvail = parseAvailabilityFromQuery(text);
  if (parsedAvail) {
    await runLiveAvailabilitySearch(parsedAvail.checkinDate, parsedAvail.checkoutDate, parsedAvail.guests);
    return;
  }

  // Assistant responds to question
  showTypingIndicator(true);
  try {
    const aiAnswer = await generateAIAnswer(text);
    showTypingIndicator(false);
    appendMessage("assistant", aiAnswer);
    await recordChatMessage("assistant", aiAnswer);
  } catch (err) {
    console.error("AI error:", err);
    showTypingIndicator(false);
    appendMessage("assistant", "I'm having a brief connection issue. Tap 'Chat with Staff' above to message our team directly!");
  }
}

async function notifyStaff(messageText) {
  staffNotifiedForSession = true;
  updateStaffBanner();

  const headerStatus = document.getElementById("chat-header-status");
  if (headerStatus && !staffActive) {
    headerStatus.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span> Staff Notified • Connecting`;
  }

  appendMessage("system", "👋 Your message has been sent to our staff. Someone from Manila Prime Staff will reply right here in just a moment!");

  try {
    await ensureVisitorAuth();
    const chatRef = doc(db, "guest-chats", chatId);
    await setDoc(chatRef, {
      id: chatId,
      status: "needs_human",
      lastInquiry: messageText,
      lastMessage: messageText,
      lastSender: "user",
      updatedAt: serverTimestamp(),
      platform: "website"
    }, { merge: true });

    // Send discord notification to staff
    await fetch(`${API_BASE_URL}/sendDiscordNotification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `🚨 **Live Guest Chat Message!**\nA website visitor sent a message to staff.\n**Chat ID:** \`${chatId}\`\n**Message:** "${messageText}"\n*Open Staff Dashboard to reply live!*`
      })
    }).catch(() => {});
  } catch (e) {
    console.warn("Error notifying staff:", e);
  }
}

async function generateAIAnswer(userQuery) {
  const unitsSummary = cachedUnits.map(u => 
    `- ${u.name} (${u.type}): ₱${getWebsiteNightlyRate(u).toLocaleString()}/night, max ${u.maxOccupancy || 4} guests.`
  ).join("\n");

  const fullPrompt = `
${STAYCATION_KNOWLEDGE}

Current Available Units on Website:
${unitsSummary}

Guest Question: "${userQuery}"

Provide a direct, friendly answer:
`;

  try {
    const response = await fetch(`${API_BASE_URL}/ai/guest-response`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        guestInquiry: userQuery,
        listingDetails: unitsSummary,
        hostInstructions: STAYCATION_KNOWLEDGE,
        model: "gemini-3.8-flash"
      })
    });

    if (response.ok) {
      const data = await response.json();
      if (data.generatedResponse) {
        return data.generatedResponse;
      }
    }
  } catch (e) {
    console.warn("Backend AI route unavailable, using smart local fallback:", e);
  }

  return getLocalFaqAnswer(userQuery);
}

function getLocalFaqAnswer(query) {
  const q = query.toLowerCase();
  if (q.includes("rate") || q.includes("price") || q.includes("cost") || q.includes("magkano")) {
    return "Our cozy studio units range from ₱1,899 to ₱2,399 per night depending on your dates. Each unit comfortably fits up to 4 guests and comes with fast fiber WiFi, Netflix, clean hotel-grade linens, and a full kitchen! You can check exact dates in the booking section above.";
  }
  if (q.includes("pool") || q.includes("swimming")) {
    return "Yes! Guests can access the resort pools at Shore Residences. Pool passes are ₱150 per person on regular weekdays/weekends and ₱300 on holidays (settled directly at the building admin counter). Heads up that pools are closed on Mondays for regular cleaning.";
  }
  if (q.includes("checkin") || q.includes("check in") || q.includes("time") || q.includes("checkout")) {
    return "Check-in starts at 2:00 PM and check-out is by 12:00 PM (noon). If you need early check-in or late check-out, just send us a message and we'll check if the unit is available for you!";
  }
  if (q.includes("pet") || q.includes("dog") || q.includes("cat")) {
    return "As much as we love pets, the Shore Residences building administration strictly prohibits pets inside the towers.";
  }
  if (q.includes("park") || q.includes("car")) {
    return "Yes, there is pay parking available in the building basement and outdoor open lots (around ₱50 for the first 4 hours, and ₱300 for overnight parking).";
  }
  return "We're here to help! Feel free to check our available units and live calendar in the booking section above, or tap 'Chat with Staff' to message our team directly.";
}

function listenToChatUpdates() {
  if (chatUnsubscribe) chatUnsubscribe();

  const chatRef = doc(db, "guest-chats", chatId);
  chatUnsubscribe = onSnapshot(chatRef, (snapshot) => {
    if (!snapshot.exists()) return;
    const data = snapshot.data();

    if (data.status === "human_active") {
      staffActive = true;
      if (currentMode === "staff") {
        updateStaffBanner();
        const headerStatus = document.getElementById("chat-header-status");
        if (headerStatus) {
          headerStatus.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span> Staff Active`;
        }
      }
    }

    if (data.messages && Array.isArray(data.messages)) {
      const latestMsg = data.messages[data.messages.length - 1];
      if (latestMsg && (latestMsg.sender === "staff" || latestMsg.sender === "host") && !latestMsg.renderedInClient) {
        appendMessage(latestMsg.sender, latestMsg.text);
        latestMsg.renderedInClient = true;
        staffActive = true;

        if (currentMode !== "staff") {
          switchToStaffMode(false);
        } else {
          updateStaffBanner();
        }
      }
    }
  }, (err) => {
    console.warn("Chat listener error:", err);
  });
}

async function recordChatMessage(sender, text) {
  try {
    await ensureVisitorAuth();
    const chatRef = doc(db, "guest-chats", chatId);
    await setDoc(chatRef, {
      id: chatId,
      lastMessage: text,
      lastSender: sender,
      updatedAt: serverTimestamp(),
      messages: arrayUnion({
        sender,
        text,
        timestamp: new Date().toISOString()
      })
    }, { merge: true });
  } catch (err) {
    console.warn("Could not record chat message:", err);
  }
}

function appendMessage(sender, text) {
  const container = document.getElementById("chat-messages");
  if (!container) return;

  const msgDiv = document.createElement("div");

  if (sender === "user") {
    msgDiv.className = "flex justify-end";
    msgDiv.innerHTML = `
      <div class="bg-midnight-navy text-white p-3 rounded-2xl rounded-tr-none shadow-sm max-w-[85%] text-xs leading-relaxed">
        ${escapeHtml(text)}
      </div>
    `;
  } else if (sender === "host" || sender === "staff") {
    msgDiv.className = "flex gap-2.5 items-start";
    msgDiv.innerHTML = `
      <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold shadow-xs">
        <i class="fas fa-user-friends text-xs"></i>
      </div>
      <div class="bg-morning-blue/60 p-3 rounded-2xl rounded-tl-none shadow-xs border border-prime-blue/30 text-midnight-navy max-w-[85%]">
        <div class="text-[10px] text-harbor-blue font-bold tracking-wide uppercase mb-1 flex items-center gap-1">
          <span class="w-1.5 h-1.5 rounded-full bg-green-500"></span> Manila Prime Staff
        </div>
        <div class="text-xs text-gray-800 leading-relaxed">${escapeHtml(text)}</div>
      </div>
    `;
  } else if (sender === "system") {
    msgDiv.className = "flex justify-center my-1";
    msgDiv.innerHTML = `
      <div class="bg-morning-blue text-harbor-blue border border-amber-200 text-xs px-3.5 py-1.5 rounded-full text-center font-medium shadow-2xs">
        ${text}
      </div>
    `;
  } else {
    // Manila Prime Chat Assistant
    msgDiv.className = "flex gap-2.5 items-start";
    msgDiv.innerHTML = `
      <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold shadow-xs">
        MP
      </div>
      <div class="bg-white p-3 rounded-2xl rounded-tl-none shadow-xs border border-gray-100 text-gray-800 max-w-[85%]">
        <div class="text-[10px] text-gray-400 font-semibold mb-1">Manila Prime Chat Assistant</div>
        <div class="text-xs text-gray-800 leading-relaxed">${escapeHtml(text).replace(/\n/g, "<br>")}</div>
      </div>
    `;
  }

  container.appendChild(msgDiv);
  container.scrollTop = container.scrollHeight;
}

function showTypingIndicator(show) {
  const container = document.getElementById("chat-messages");
  const existing = document.getElementById("chat-typing-indicator");
  if (existing) existing.remove();

  if (show && container) {
    const indicator = document.createElement("div");
    indicator.id = "chat-typing-indicator";
    indicator.className = "flex gap-2.5 items-center text-gray-400 text-xs py-1";
    indicator.innerHTML = `
      <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold">
        MP
      </div>
      <div class="bg-white px-3 py-2 rounded-2xl rounded-tl-none border border-gray-100 flex items-center gap-1">
        <span class="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce"></span>
        <span class="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.2s]"></span>
        <span class="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.4s]"></span>
      </div>
    `;
    container.appendChild(indicator);
    container.scrollTop = container.scrollHeight;
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

const MONTH_MAP = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function toIsoDate(year, monthIndex, day) {
  const d = new Date(Date.UTC(year, monthIndex, day));
  if (Number.isNaN(d.getTime()) || d.getUTCMonth() !== monthIndex || d.getUTCDate() !== day) {
    return null;
  }
  return d.toISOString().split("T")[0];
}

function parseAvailabilityFromQuery(text) {
  const input = String(text || "").trim();
  const guestsMatch = input.match(/\b(\d{1,2})\s*(?:guests?|pax|people|persons?|adults?)\b/i);
  const guests = guestsMatch ? Math.max(1, Math.min(8, parseInt(guestsMatch[1], 10))) : 2;

  // Pattern 1: ISO dates (2026-12-24 to 2026-12-26)
  const isoMatches = [...input.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)].map(m => m[1]);
  if (isoMatches.length >= 2 && isoMatches[1] > isoMatches[0]) {
    return { checkinDate: isoMatches[0], checkoutDate: isoMatches[1], guests };
  }

  // Pattern 2: Month Day to [Month] Day (e.g. "Dec 24 to Dec 26", "Dec 24-26")
  const now = new Date();
  const curYear = now.getFullYear();
  const monthDayRe = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?\s*(?:to|-|–|until|through)\s*(?:(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?\b/i;
  const md = input.match(monthDayRe);
  if (md) {
    const m1 = MONTH_MAP[md[1].toLowerCase()];
    const d1 = parseInt(md[2], 10);
    const y1 = md[3] ? parseInt(md[3], 10) : curYear;
    const m2 = md[4] ? MONTH_MAP[md[4].toLowerCase()] : m1;
    const d2 = parseInt(md[5], 10);
    let y2 = md[6] ? parseInt(md[6], 10) : y1;

    let ci = toIsoDate(y1, m1, d1);
    let co = toIsoDate(y2, m2, d2);
    if (!ci || !co) return null;

    if (!md[3] && ci < now.toISOString().split("T")[0]) {
      ci = toIsoDate(y1 + 1, m1, d1);
      co = toIsoDate((md[6] ? y2 : y1 + 1), m2, d2);
    }
    if (co && ci && co <= ci && !md[6]) {
      co = toIsoDate(y2 + 1, m2, d2);
    }
    if (ci && co && co > ci) {
      return { checkinDate: ci, checkoutDate: co, guests };
    }
  }

  return null;
}

function renderAvailabilityCheckerCard() {
  const container = document.getElementById("chat-messages");
  if (!container) return;

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextDay = new Date(tomorrow);
  nextDay.setDate(nextDay.getDate() + 2);
  const ciDef = tomorrow.toISOString().split("T")[0];
  const coDef = nextDay.toISOString().split("T")[0];

  const card = document.createElement("div");
  card.className = "flex gap-2.5 items-start";
  card.innerHTML = `
    <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold shadow-xs">
      MP
    </div>
    <div class="bg-white p-3.5 rounded-2xl rounded-tl-none shadow-xs border border-gray-200 text-gray-800 w-full max-w-[88%] text-xs space-y-2.5">
      <div class="font-bold text-midnight-navy">Check Live Unit Availability</div>
      <div class="grid grid-cols-2 gap-2">
        <label class="block">
          <span class="text-[10px] font-semibold text-gray-500 uppercase">Check-in</span>
          <input type="date" class="ai-avail-ci mt-0.5 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-[11px] bg-gray-50 outline-none focus:border-prime-blue" min="${new Date().toISOString().split("T")[0]}" value="${ciDef}" />
        </label>
        <label class="block">
          <span class="text-[10px] font-semibold text-gray-500 uppercase">Check-out</span>
          <input type="date" class="ai-avail-co mt-0.5 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-[11px] bg-gray-50 outline-none focus:border-prime-blue" min="${ciDef}" value="${coDef}" />
        </label>
      </div>
      <div class="flex items-end gap-2">
        <label class="block w-24">
          <span class="text-[10px] font-semibold text-gray-500 uppercase">Guests</span>
          <input type="number" min="1" max="6" value="2" class="ai-avail-guests mt-0.5 w-full border border-gray-200 rounded-lg px-2 py-1.5 text-[11px] bg-gray-50 outline-none focus:border-prime-blue" />
        </label>
        <button type="button" class="ai-avail-go flex-1 bg-prime-blue hover:bg-harbor-blue text-white font-bold py-1.5 px-3 rounded-lg text-[11px] transition-colors cursor-pointer">
          Find Open Units
        </button>
      </div>
    </div>
  `;
  container.appendChild(card);
  container.scrollTop = container.scrollHeight;

  const ciInput = card.querySelector(".ai-avail-ci");
  const coInput = card.querySelector(".ai-avail-co");
  const guestsInput = card.querySelector(".ai-avail-guests");
  const goBtn = card.querySelector(".ai-avail-go");

  ciInput.addEventListener("change", () => {
    if (coInput.value <= ciInput.value) {
      const next = new Date(`${ciInput.value}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      coInput.value = next.toISOString().split("T")[0];
    }
    coInput.min = ciInput.value;
  });

  goBtn.addEventListener("click", async () => {
    const ci = ciInput.value;
    const co = coInput.value;
    const guests = Math.max(1, parseInt(guestsInput.value || "2", 10) || 2);
    if (!ci || !co || co <= ci) {
      appendMessage("system", "Please select a check-out date after check-in.");
      return;
    }
    goBtn.disabled = true;
    goBtn.textContent = "Checking...";
    await runLiveAvailabilitySearch(ci, co, guests);
    goBtn.disabled = false;
    goBtn.textContent = "Find Open Units";
  });
}

async function runLiveAvailabilitySearch(checkinDate, checkoutDate, guests = 2) {
  showTypingIndicator(true);
  try {
    const res = await fetch(`${API_BASE_URL}/ai/check-availability`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkinDate, checkoutDate, guests }),
    });
    const data = await res.json();
    showTypingIndicator(false);

    if (!res.ok) {
      appendMessage("assistant", data?.error || "Sorry, I couldn't check availability for those dates. Please try the booking calendar above!");
      return;
    }

    renderAvailabilityResultsCard(data);
    await recordChatMessage(
      "assistant",
      `Checked availability for ${data.checkinDate} to ${data.checkoutDate} (${data.totalGuests} guests): ${data.availableCount} unit(s) open.`
    );
  } catch (err) {
    console.warn("Availability check failed:", err);
    showTypingIndicator(false);
    appendMessage("assistant", "I couldn't reach our live calendar right now. Please check dates directly in the booking section above or tap 'Chat with Staff'.");
  }
}

function renderAvailabilityResultsCard(data) {
  const container = document.getElementById("chat-messages");
  if (!container) return;

  const units = Array.isArray(data.availableUnits) ? data.availableUnits : [];
  const wrap = document.createElement("div");
  wrap.className = "flex gap-2.5 items-start";

  if (units.length === 0) {
    wrap.innerHTML = `
      <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold shadow-xs">MP</div>
      <div class="bg-white p-3.5 rounded-2xl rounded-tl-none shadow-xs border border-gray-100 text-gray-800 max-w-[88%] text-xs leading-relaxed">
        Sorry! All units appear booked for <strong>${escapeHtml(data.checkinDate)} → ${escapeHtml(data.checkoutDate)}</strong> (${Number(data.totalGuests)} guests). Try nearby dates or tap <strong>Chat with Staff</strong> so we can check cancellations for you.
      </div>
    `;
    container.appendChild(wrap);
    container.scrollTop = container.scrollHeight;
    return;
  }

  const shown = units.slice(0, 5);
  const cardsHtml = shown.map((u) => {
    const extraNote = u.extraPax > 0
      ? `<div class="text-[10px] text-amber-700">+₱${Number(u.extraGuestTotal).toLocaleString()} extra guest (${u.extraPax} pax × ₱${Number(u.extraGuestFee).toLocaleString()}/night)</div>`
      : `<div class="text-[10px] text-gray-500">₱${Number(u.websiteNightlyRate).toLocaleString()}/night × ${u.nights} night${u.nights > 1 ? "s" : ""}</div>`;
    return `
      <div class="border border-gray-200 rounded-xl p-2.5 bg-gray-50/70 space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-midnight-navy text-[11px] truncate">${escapeHtml(u.name)}</div>
            <div class="text-[10px] text-gray-500 truncate">${escapeHtml(u.tower)} · Max ${u.maxOccupancy}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="font-extrabold text-midnight-navy text-xs">₱${Number(u.totalAmount).toLocaleString()}</div>
            <div class="text-[9px] text-gray-400">total</div>
          </div>
        </div>
        ${extraNote}
        <button
          type="button"
          class="ai-book-unit-btn w-full bg-prime-blue hover:bg-harbor-blue text-white font-bold py-1.5 rounded-lg text-[11px] transition-colors cursor-pointer"
          data-unit-id="${escapeHtml(u.unitId)}"
          data-checkin="${escapeHtml(data.checkinDate)}"
          data-checkout="${escapeHtml(data.checkoutDate)}"
          data-guests="${Number(data.totalGuests)}"
        >
          Book ${escapeHtml(u.name)} →
        </button>
      </div>
    `;
  }).join("");

  const moreNote = units.length > shown.length
    ? `<div class="text-[10px] text-gray-500 text-center pt-0.5">+${units.length - shown.length} more unit${units.length - shown.length > 1 ? "s" : ""} open in the booking calendar.</div>`
    : "";

  wrap.innerHTML = `
    <div class="w-7 h-7 rounded-full bg-prime-blue text-white flex items-center justify-center text-xs shrink-0 font-bold shadow-xs">MP</div>
    <div class="bg-white p-3.5 rounded-2xl rounded-tl-none shadow-xs border border-gray-100 text-gray-800 w-full max-w-[90%] text-xs space-y-2">
      <div>
        <strong>${units.length} unit${units.length > 1 ? "s" : ""} available</strong> for
        <strong>${escapeHtml(data.checkinDate)} → ${escapeHtml(data.checkoutDate)}</strong>
        (${data.nights} night${data.nights > 1 ? "s" : ""}, ${Number(data.totalGuests)} guest${data.totalGuests > 1 ? "s" : ""}):
      </div>
      <div class="space-y-2">${cardsHtml}</div>
      ${moreNote}
    </div>
  `;

  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;

  wrap.querySelectorAll(".ai-book-unit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const unitId = btn.getAttribute("data-unit-id");
      const checkinDate = btn.getAttribute("data-checkin");
      const checkoutDate = btn.getAttribute("data-checkout");
      const adults = Math.max(1, parseInt(btn.getAttribute("data-guests") || "2", 10) || 2);
      toggleChatWindow(false);
      if (!document.getElementById("booking")) {
        const q = new URLSearchParams();
        if (unitId) q.set("unit", unitId);
        if (checkinDate) q.set("checkin", checkinDate);
        if (checkoutDate) q.set("checkout", checkoutDate);
        q.set("adults", String(adults));
        window.location.href = `/book?${q.toString()}`;
        return;
      }
      window.dispatchEvent(new CustomEvent("mp:unitSelected", {
        detail: { unitId, checkinDate, checkoutDate, adults, children: 0, scroll: true },
      }));
    });
  });
}

export async function requestStaff(initialQuery = "") {
  if (initialQuery) {
    switchToStaffMode(false);
    await notifyStaff(initialQuery);
  } else {
    switchToStaffMode(true);
  }
}

export { requestStaff as requestHumanHost };
