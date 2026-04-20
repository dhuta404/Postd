import { auth } from "./firebase.js";
import { apiFetch, toQuery } from "./api.js";
import { syncCurrentUser } from "./userSync.js";

let currentTab = new URLSearchParams(window.location.search).get("tab") || "inbox";
let messageCache = [];

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function snippet(text = "") {
  if (text.length <= 120) {
    return text;
  }

  return `${text.slice(0, 117)}...`;
}

function postcardFront(payload = {}) {
  const background = payload.backgroundImage
    ? `background-image:url('${payload.backgroundImage}');background-size:cover;background-position:center;`
    : "";

  const images = (payload.images || []).slice(0, 3).map((src) => `<img src="${src}" alt="Postcard image">`).join("");
  const stickers = (payload.frontStickers || []).map((sticker) => `
    <img class="detail-sticker" src="${sticker.src}" alt="" style="left:${sticker.left}px;top:${sticker.top}px;width:${sticker.size || 60}px;height:${sticker.size || 60}px;">
  `).join("");

  return `
    <div class="detail-postcard-front" style="${background}">
      <div class="detail-image-grid count-${Math.max((payload.images || []).length, 1)}">${images}</div>
      ${stickers}
    </div>
  `;
}

function postcardBack(message) {
  const payload = message.payload || {};
  const recipient = escapeHtml(payload.recipientDisplay || `Dear ${message.recipientName || "Friend"}`);
  const body = escapeHtml(message.body || "");
  const stickers = (payload.backStickers || []).map((sticker) => `
    <img class="detail-sticker" src="${sticker.src}" alt="" style="left:${sticker.left}px;top:${sticker.top}px;width:${sticker.size || 60}px;height:${sticker.size || 60}px;">
  `).join("");

  return `
    <div class="detail-postcard-back" style="${payload.cardBackStyle || ""}">
      <div class="detail-postcard-copy">
        <div class="detail-postcard-recipient" style="${payload.recipientStyle || ""}">${recipient}</div>
        <div class="detail-postcard-message" style="${payload.bodyStyle || ""}">${body}</div>
      </div>
      ${stickers}
      <div class="detail-postcard-stamp">Stamp</div>
    </div>
  `;
}

function messageCard(message) {
  const person = currentTab === "inbox" ? message.senderName : message.recipientName;
  const line = currentTab === "inbox" ? `From ${person}` : `To ${person}`;

  return `
    <div class="swiper-slide">
      <div class="card cardBack-1">
        <div class="card-content">
          <h3>${escapeHtml(message.subject || "Postcard")}</h3>
          <p>${escapeHtml(snippet(message.body || ""))}</p>
          <small>${escapeHtml(line)}</small>
          <small>${new Date(message.createdAt).toLocaleString()}</small>
          <button class="btn-primary open-message-btn" data-message-id="${message.id}">Open Message</button>
        </div>
      </div>
    </div>
  `;
}

function renderMessages(messages) {
  const wrapper = document.querySelector(".swiper-wrapper");

  if (!wrapper) {
    return;
  }

  if (!messages.length) {
    wrapper.innerHTML = `
      <div class="swiper-slide">
        <div class="card cardFront">
          <div class="card-content">
            <h3>No messages yet</h3>
            <p>Your ${currentTab} is empty right now.</p>
          </div>
        </div>
      </div>
    `;
    return;
  }

  wrapper.innerHTML = messages.map(messageCard).join("");

  wrapper.querySelectorAll(".open-message-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const message = messageCache.find((item) => item.id === Number(button.dataset.messageId));
      if (message) {
        openMessage(message);
      }
    });
  });
}

function initSwiper() {
  if (!window.Swiper) {
    return;
  }

  if (window.postdSwiper) {
    window.postdSwiper.destroy(true, true);
  }

  window.postdSwiper = new window.Swiper(".message-swiper", {
    slidesPerView: 1,
    effect: "cards",
    grabCursor: true,
    navigation: {
      nextEl: ".swiper-button-next",
      prevEl: ".swiper-button-prev"
    },
    pagination: {
      el: ".swiper-pagination",
      clickable: true
    }
  });
}

function setActiveTab() {
  document.querySelectorAll(".menu-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.tab === currentTab);
  });
}

async function loadMessages(tab = currentTab) {
  const user = auth.currentUser;

  if (!user) {
    renderMessages([]);
    return;
  }

  currentTab = tab;
  setActiveTab();

  messageCache = await apiFetch(`/api/messages/${tab}${toQuery({ uid: user.uid })}`);
  renderMessages(messageCache);
  initSwiper();
}

function ensureModal() {
  let modal = document.getElementById("messageDetailModal");

  if (modal) {
    return modal;
  }

  modal = document.createElement("div");
  modal.id = "messageDetailModal";
  modal.className = "message-detail-modal";
  modal.innerHTML = `
    <div class="message-detail-sheet">
      <button type="button" class="message-detail-close" aria-label="Close message">×</button>
      <div class="message-detail-toolbar">
        <button type="button" class="outline-btn detail-front-btn active">Front</button>
        <button type="button" class="outline-btn detail-back-btn">Back</button>
      </div>
      <div class="message-detail-meta"></div>
      <div class="message-detail-stage"></div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector(".message-detail-close").addEventListener("click", () => {
    modal.classList.remove("open");
  });

  modal.addEventListener("click", (event) => {
    if (event.target === modal) {
      modal.classList.remove("open");
    }
  });

  return modal;
}

function openMessage(message) {
  const modal = ensureModal();
  const frontBtn = modal.querySelector(".detail-front-btn");
  const backBtn = modal.querySelector(".detail-back-btn");
  const meta = modal.querySelector(".message-detail-meta");
  const stage = modal.querySelector(".message-detail-stage");
  const person = currentTab === "inbox" ? message.senderName : message.recipientName;
  const line = currentTab === "inbox" ? `From ${person}` : `To ${person}`;

  meta.innerHTML = `
    <h3>${escapeHtml(message.subject || "Postcard")}</h3>
    <p>${escapeHtml(line)} · ${new Date(message.createdAt).toLocaleString()}</p>
  `;

  const renderSide = (side) => {
    frontBtn.classList.toggle("active", side === "front");
    backBtn.classList.toggle("active", side === "back");
    stage.innerHTML = side === "front" ? postcardFront(message.payload || {}) : postcardBack(message);
  };

  frontBtn.onclick = () => renderSide("front");
  backBtn.onclick = () => renderSide("back");

  renderSide("front");
  modal.classList.add("open");
}

window.showInbox = () => loadMessages("inbox");
window.showOutbox = () => loadMessages("outbox");

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    renderMessages([]);
    return;
  }

  try {
    await syncCurrentUser();
    await loadMessages(currentTab);
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
});
