import { auth } from "./firebase.js";
import { apiFetch, toQuery } from "./api.js";
import { syncCurrentUser } from "./userSync.js";

const MAX_WORDS = 300;
const DRAFT_STORAGE_KEY = "postd-postcard-drafts";
const state = {
  templateIndex: 0,
  selectedRecipient: null,
  backgroundImage: "",
  images: [],
  frontStickers: [],
  backStickers: []
};

const templates = [
  {
    name: "Classic",
    cardBack: {
      background: "var(--sky-blue)",
      padding: "2rem 2.5rem"
    },
    recipient: {
      fontFamily: "'Georgia', serif",
      fontSize: "1.1rem",
      color: "var(--pure-white)",
      fontStyle: "italic"
    },
    body: {
      fontFamily: "'Georgia', serif",
      fontSize: "1rem",
      color: "var(--pure-white)",
      lineHeight: "1.8"
    }
  },
  {
    name: "Modern",
    cardBack: {
      background: "var(--pure-white)",
      padding: "2rem"
    },
    recipient: {
      fontFamily: "'Figtree', sans-serif",
      fontSize: "1.2rem",
      color: "var(--deep-sea)",
      textTransform: "uppercase",
      letterSpacing: "0.12em"
    },
    body: {
      fontFamily: "'Figtree', sans-serif",
      fontSize: "1rem",
      color: "var(--pure-black)",
      lineHeight: "1.6"
    }
  },
  {
    name: "Vintage",
    cardBack: {
      background: "var(--parchement-paper)",
      padding: "2.5rem"
    },
    recipient: {
      fontFamily: "'Courier New', monospace",
      fontSize: "1rem",
      color: "var(--terracotta)"
    },
    body: {
      fontFamily: "'Courier New', monospace",
      fontSize: "0.95rem",
      color: "var(--deep-sea)",
      lineHeight: "1.7"
    }
  },
  {
    name: "Techno",
    cardBack: {
      background: "var(--pure-black)",
      padding: "2rem"
    },
    recipient: {
      fontFamily: "'Courier New', monospace",
      fontSize: "1rem",
      color: "var(--sky-blue)",
      textTransform: "uppercase",
      letterSpacing: "0.15em"
    },
    body: {
      fontFamily: "'Courier New', monospace",
      fontSize: "0.85rem",
      color: "var(--default-gray)",
      lineHeight: "1.7"
    }
  },
  {
    name: "Icy",
    cardBack: {
      background: "linear-gradient(135deg, #dff4f7 0%, var(--pure-white) 50%, #e8f6fa 100%)",
      padding: "2rem 2.5rem"
    },
    recipient: {
      fontFamily: "'Palatino Linotype', serif",
      fontSize: "1.1rem",
      color: "var(--sky-blue)",
      fontStyle: "italic"
    },
    body: {
      fontFamily: "'Palatino Linotype', serif",
      fontSize: "1rem",
      color: "var(--deep-sea)",
      lineHeight: "1.8"
    }
  },
  {
    name: "Lovebug",
    cardBack: {
      background: "#fdf0f0",
      padding: "2rem 2.5rem"
    },
    recipient: {
      fontFamily: "'Brush Script MT', cursive",
      fontSize: "1.35rem",
      color: "var(--red-wine)"
    },
    body: {
      fontFamily: "'Georgia', serif",
      fontSize: "1rem",
      color: "var(--terracotta)",
      lineHeight: "1.8"
    }
  },
  {
    name: "Earthy",
    cardBack: {
      background: "var(--parchement-paper)",
      padding: "2rem 2.5rem"
    },
    recipient: {
      fontFamily: "'Trebuchet MS', sans-serif",
      fontSize: "1.1rem",
      color: "var(--moss-green)"
    },
    body: {
      fontFamily: "'Figtree', sans-serif",
      fontSize: "1rem",
      color: "var(--terracotta)",
      lineHeight: "1.75"
    }
  },
  {
    name: "Pride",
    cardBack: {
      background: "linear-gradient(135deg, var(--red-wine), var(--terracotta), var(--sunshine-yellow), var(--moss-green), var(--sky-blue), var(--cherrry-blossom))",
      padding: "2rem 2.5rem"
    },
    recipient: {
      fontFamily: "'Impact', sans-serif",
      fontSize: "1.2rem",
      color: "var(--pure-white)",
      textTransform: "uppercase"
    },
    body: {
      fontFamily: "'Figtree', sans-serif",
      fontSize: "1rem",
      color: "var(--pure-white)",
      lineHeight: "1.7"
    }
  },
  {
    name: "Cotton Candy",
    cardBack: {
      background: "linear-gradient(135deg, var(--cherrry-blossom) 0%, #c8e6ff 50%, var(--light-green) 100%)",
      padding: "2rem 2.5rem"
    },
    recipient: {
      fontFamily: "'Comic Sans MS', cursive",
      fontSize: "1.1rem",
      color: "var(--deep-sea)"
    },
    body: {
      fontFamily: "'Comic Sans MS', cursive",
      fontSize: "0.95rem",
      color: "var(--deep-sea)",
      lineHeight: "1.8"
    }
  }
];

function qs(id) {
  return document.getElementById(id);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function serializeStyles(styleObject = {}) {
  return Object.entries(styleObject)
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)}:${value}`)
    .join(";");
}

function updateWordCount() {
  const text = qs("messageInput")?.value.trim() || "";
  const count = text ? text.split(/\s+/).length : 0;
  const counter = qs("wordCount");

  if (counter) {
    counter.textContent = String(count);
  }
}

function updateRecipientHighlight() {
  const input = qs("recipient");

  if (!input) {
    return;
  }

  input.classList.toggle("recipient-picked", Boolean(state.selectedRecipient?.firebaseUid));
}

function currentTemplate() {
  return templates[state.templateIndex] || templates[0];
}

function recipientDisplay() {
  const value = qs("recipient")?.value.trim() || "";

  if (!value) {
    return "Dear Friend,";
  }

  if (/^dear[:\s]/i.test(value)) {
    return value.endsWith(",") ? value : `${value},`;
  }

  return `Dear ${value.replace(/^dear/i, "").trim()},`;
}

function setPreviewText() {
  qs("cardRecipient").textContent = recipientDisplay();
  qs("cardMessage").textContent = qs("messageInput")?.value.trim() || "Your message will appear here after you click Preview.";
}

function updateTemplateSelection() {
  document.querySelectorAll(".templates-dropdown-content .themeImgContainer").forEach((item, index) => {
    item.classList.toggle("selected-theme", index === state.templateIndex);
  });
}

function applyTemplate(index) {
  state.templateIndex = index;
  const template = currentTemplate();
  const cardBack = qs("cardBack");
  const recipient = qs("cardRecipient");
  const body = qs("cardMessage");

  Object.assign(cardBack.style, template.cardBack);
  Object.assign(recipient.style, template.recipient);
  Object.assign(body.style, template.body);

  updateTemplateSelection();
}

async function filesToDataUrls(files) {
  return Promise.all(files.map((file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  })));
}

function renderImages() {
  const front = qs("cardFront");
  const grid = qs("imageGrid");
  const hint = qs("uploadHint");

  if (!grid || !front || !hint) {
    return;
  }

  if (!state.images.length) {
    grid.innerHTML = "";
    grid.style.display = "none";
    hint.style.display = "block";
    front.classList.remove("has-images");
    return;
  }

  grid.className = `image-grid count-${Math.min(state.images.length, 3)}`;
  grid.innerHTML = state.images.slice(0, 3).map((src, index) => `<img src="${src}" alt="Uploaded image ${index + 1}">`).join("");
  grid.style.display = "grid";
  hint.style.display = "none";
  front.classList.add("has-images");
}

function renderBackground() {
  const front = qs("cardFront");

  if (!front) {
    return;
  }

  if (!state.backgroundImage) {
    front.style.backgroundImage = "";
    return;
  }

  front.style.backgroundImage = `url('${state.backgroundImage}')`;
  front.style.backgroundSize = "cover";
  front.style.backgroundPosition = "center";
}

function buildStickerElement(sticker, side) {
  const stickerEl = document.createElement("img");
  stickerEl.src = sticker.src;
  stickerEl.className = "sticker";
  stickerEl.dataset.stickerId = sticker.id;
  stickerEl.style.left = `${sticker.left}px`;
  stickerEl.style.top = `${sticker.top}px`;
  stickerEl.style.width = `${sticker.size || 60}px`;
  stickerEl.style.height = `${sticker.size || 60}px`;

  enableStickerDrag(stickerEl, side);
  return stickerEl;
}

function renderStickers() {
  [qs("cardFront"), qs("cardBack")].forEach((side) => {
    side?.querySelectorAll(".sticker").forEach((sticker) => sticker.remove());
  });

  state.frontStickers.forEach((sticker) => {
    qs("cardFront")?.appendChild(buildStickerElement(sticker, "front"));
  });

  state.backStickers.forEach((sticker) => {
    qs("cardBack")?.appendChild(buildStickerElement(sticker, "back"));
  });
}

function stickerCollection(side) {
  return side === "front" ? state.frontStickers : state.backStickers;
}

function enableStickerDrag(element, side) {
  const host = side === "front" ? qs("cardFront") : qs("cardBack");
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;

  const onMove = (event) => {
    if (!dragging || !host) {
      return;
    }

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const maxX = Math.max(host.clientWidth - element.offsetWidth, 0);
    const maxY = Math.max(host.clientHeight - element.offsetHeight, 0);
    const left = clamp(originX + dx, 0, maxX);
    const top = clamp(originY + dy, 0, maxY);

    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  };

  const onUp = () => {
    if (!dragging) {
      return;
    }

    dragging = false;
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);

    const target = stickerCollection(side).find((item) => item.id === element.dataset.stickerId);
    if (target) {
      target.left = parseInt(element.style.left, 10) || 0;
      target.top = parseInt(element.style.top, 10) || 0;
    }
  };

  element.addEventListener("pointerdown", (event) => {
    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    originX = parseInt(element.style.left, 10) || 0;
    originY = parseInt(element.style.top, 10) || 0;
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  });
}

function addSticker(src) {
  const side = qs("previewBox")?.classList.contains("flipped") ? "back" : "front";
  const collection = stickerCollection(side);

  collection.push({
    id: `${side}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    src,
    left: side === "front" ? 210 : 80,
    top: 90,
    size: 60
  });

  renderStickers();
}

function applyBackground(src) {
  state.backgroundImage = src;
  renderBackground();
}

async function handleImageUpload(event) {
  const files = Array.from(event.target.files || []).slice(0, 3);

  if (!files.length) {
    return;
  }

  state.images = await filesToDataUrls(files);
  renderImages();
}

function previewMessage() {
  setPreviewText();
  qs("previewBox")?.classList.add("flipped");
}

function flipCard() {
  qs("previewBox")?.classList.toggle("flipped");
}

function loadDrafts() {
  return JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || "[]");
}

function storeDrafts(drafts) {
  localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
}

function renderDraftList() {
  const container = qs("drafts-drop");
  const drafts = loadDrafts();

  if (!container) {
    return;
  }

  if (!drafts.length) {
    container.innerHTML = `<p class="small-text">No saved drafts yet.</p>`;
    return;
  }

  container.innerHTML = drafts.map((draft) => `
    <button type="button" class="draft-chip" data-draft-id="${draft.id}">
      <strong>${draft.recipientDisplay || "Untitled draft"}</strong>
      <span>${new Date(draft.savedAt).toLocaleString()}</span>
    </button>
  `).join("");

  container.querySelectorAll(".draft-chip").forEach((button) => {
    button.addEventListener("click", () => {
      const draft = drafts.find((item) => item.id === button.dataset.draftId);
      if (draft) {
        restoreDraft(draft);
      }
    });
  });
}

function draftPayload() {
  return {
    templateIndex: state.templateIndex,
    backgroundImage: state.backgroundImage,
    images: state.images,
    frontStickers: state.frontStickers,
    backStickers: state.backStickers,
    selectedRecipient: state.selectedRecipient,
    recipientValue: qs("recipient")?.value || "",
    recipientDisplay: recipientDisplay(),
    message: qs("messageInput")?.value || ""
  };
}

function restoreDraft(draft) {
  state.templateIndex = draft.templateIndex ?? 0;
  state.backgroundImage = draft.backgroundImage || "";
  state.images = draft.images || [];
  state.frontStickers = draft.frontStickers || [];
  state.backStickers = draft.backStickers || [];
  state.selectedRecipient = draft.selectedRecipient || null;

  qs("recipient").value = draft.recipientValue || "";
  qs("messageInput").value = draft.message || "";

  applyTemplate(state.templateIndex);
  renderBackground();
  renderImages();
  renderStickers();
  updateWordCount();
  updateRecipientHighlight();
  setPreviewText();
}

function saveMessage() {
  const drafts = loadDrafts();
  const payload = draftPayload();

  drafts.unshift({
    id: `draft-${Date.now()}`,
    savedAt: new Date().toISOString(),
    ...payload
  });

  storeDrafts(drafts.slice(0, 12));
  renderDraftList();
  window.showNotification?.("Draft saved.");
}

function renderSuggestions(users) {
  const container = qs("recipientSuggestions");

  if (!container) {
    return;
  }

  if (!users.length) {
    container.innerHTML = "";
    container.classList.remove("open");
    return;
  }

  container.innerHTML = users.map((user) => `
    <button
      type="button"
      class="recipient-suggestion ${state.selectedRecipient?.firebaseUid === user.firebaseUid ? "selected" : ""}"
      data-uid="${user.firebaseUid}"
      data-email="${user.email}"
      data-name="${user.name}"
      data-contact="${user.isContact ? "true" : "false"}"
    >
      <strong>${user.name}</strong>
      <span>${user.email}</span>
      <small>${user.contactLabel || (user.isContact ? "Existing contact" : "Campus user")}</small>
    </button>
  `).join("");

  container.classList.add("open");

  container.querySelectorAll(".recipient-suggestion").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedRecipient = {
        firebaseUid: button.dataset.uid,
        email: button.dataset.email,
        name: button.dataset.name
      };
      qs("recipient").value = `Dear ${button.dataset.name}`;
      updateRecipientHighlight();
      renderSuggestions([]);
      setPreviewText();
    });
  });
}

async function searchRecipients() {
  const user = auth.currentUser;
  const value = qs("recipient")?.value.trim() || "";

  setPreviewText();

  if (!user) {
    renderSuggestions([]);
    return;
  }

  if (value.length < 1) {
    if (!state.selectedRecipient) {
      try {
        const contacts = await apiFetch(`/api/users/search${toQuery({ uid: user.uid, q: "" })}`);
        renderSuggestions(contacts);
      } catch {
        renderSuggestions([]);
      }
      return;
    }

    renderSuggestions([]);
    return;
  }

  if (state.selectedRecipient && value !== `Dear ${state.selectedRecipient.name}`) {
    state.selectedRecipient = null;
    updateRecipientHighlight();
  }

  try {
    const users = await apiFetch(`/api/users/search${toQuery({ uid: user.uid, q: value })}`);
    renderSuggestions(users);
  } catch (error) {
    renderSuggestions([]);
  }
}

async function sendMessage() {
  const user = auth.currentUser;

  if (!user) {
    window.showNotification?.("Please sign in before sending a postcard.", "error");
    return;
  }

  if (!state.selectedRecipient?.firebaseUid) {
    window.showNotification?.("Pick a recipient from the dropdown suggestions.", "error");
    return;
  }

  const body = qs("messageInput")?.value.trim() || "";

  if (!body) {
    window.showNotification?.("Write a message before sending.", "error");
    return;
  }

  try {
    const profile = await syncCurrentUser();

    await apiFetch("/api/messages", {
      method: "POST",
      body: {
        senderUid: user.uid,
        senderEmail: profile.email,
        senderName: profile.name,
        recipientUid: state.selectedRecipient.firebaseUid,
        recipientEmail: state.selectedRecipient.email,
        recipientName: state.selectedRecipient.name,
        subject: `${currentTemplate().name} Postcard`,
        body,
        payload: {
          template: currentTemplate().name,
          recipientDisplay: recipientDisplay(),
          backgroundImage: state.backgroundImage,
          images: state.images,
          frontStickers: state.frontStickers,
          backStickers: state.backStickers,
          cardBackStyle: serializeStyles(currentTemplate().cardBack),
          recipientStyle: serializeStyles(currentTemplate().recipient),
          bodyStyle: serializeStyles(currentTemplate().body)
        }
      }
    });

    window.showNotification?.("Postcard sent to Messages.");
    window.location.href = "/pages/message_inbox.html?tab=outbox";
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
}

function prefillRecipientFromQuery() {
  const search = new URLSearchParams(window.location.search);
  const uid = search.get("to");
  const name = search.get("name");
  const email = search.get("email");

  if (!uid) {
    return;
  }

  state.selectedRecipient = {
    firebaseUid: uid,
    name: name || "",
    email: email || ""
  };

  qs("recipient").value = name ? `Dear ${name}` : "";
  updateRecipientHighlight();
  setPreviewText();
}

function initDropdowns() {
  document.querySelectorAll(".sidebar li[data-toggle]").forEach((item) => {
    item.addEventListener("click", () => {
      const target = qs(item.dataset.toggle);

      document.querySelectorAll(".sidebar-dropdown").forEach((panel) => {
        if (panel !== target) {
          panel.classList.remove("dropdown-open");
        }
      });

      target?.classList.toggle("dropdown-open");
    });
  });
}

function init() {
  qs("messageInput")?.addEventListener("input", () => {
    updateWordCount();
    setPreviewText();
  });
  qs("recipient")?.addEventListener("input", searchRecipients);
  qs("recipient")?.addEventListener("focus", searchRecipients);
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".recipient-field")) {
      renderSuggestions([]);
    }
  });

  applyTemplate(0);
  renderBackground();
  renderImages();
  renderDraftList();
  updateWordCount();
  setPreviewText();
  updateRecipientHighlight();
  initDropdowns();
  prefillRecipientFromQuery();
}

window.flipCard = flipCard;
window.previewMessage = previewMessage;
window.handleImageUpload = handleImageUpload;
window.applyTemplate = applyTemplate;
window.addSticker = addSticker;
window.applyBackground = applyBackground;
window.saveMessage = saveMessage;
window.sendMessage = sendMessage;

document.addEventListener("DOMContentLoaded", init);
