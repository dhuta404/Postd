import { auth, db } from "./firebase.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/12.10.0/firebase-firestore.js";
import { apiFetch, toQuery } from "./api.js";
import { syncCurrentUser } from "./userSync.js";

function setText(id, value, fallback = "") {
  const node = document.getElementById(id);
  if (node) {
    node.textContent = value || fallback;
  }
}

function setValue(id, value) {
  const node = document.getElementById(id);
  if (node) {
    node.value = value || "";
  }
}

function setImage(id, src) {
  const node = document.getElementById(id);
  if (node && src) {
    node.src = src;
  }
}

function activityCard(post, label) {
  return `
    <article class="activity-card ${post.noteColor || "blue"}">
      <p class="xt-small-text">${label}</p>
      <h5>${post.title}</h5>
      <p>${post.content}</p>
      <div class="activity-meta">
        <span>${post.likeCount} likes</span>
        <span>${post.bookmarkCount} bookmarks</span>
      </div>
    </article>
  `;
}

function renderActivity(activity) {
  const container = document.querySelector(".activity-cards");

  if (!container) {
    return;
  }

  const ownPosts = activity.ownPosts || [];
  const bookmarked = activity.bookmarkedPosts || [];

  container.innerHTML = `
    <section class="activity-section">
      <h5>My Bulletin Stickers</h5>
      <div class="activity-grid">
        ${ownPosts.length
          ? ownPosts.map((post) => activityCard(post, "My post")).join("")
          : `<p class="small-text">No stickers posted yet.</p>`}
      </div>
    </section>
    <section class="activity-section">
      <h5>Bookmarked Posts</h5>
      <div class="activity-grid">
        ${bookmarked.length
          ? bookmarked.map((post) => activityCard(post, `By ${post.authorName || "Postd user"}`)).join("")
          : `<p class="small-text">No bookmarks yet.</p>`}
      </div>
    </section>
  `;
}

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    return;
  }

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const localProfile = snap.exists() ? snap.data() : {};

    await syncCurrentUser({
      name: localProfile.name || user.displayName || user.email?.split("@")[0] || "Postd user",
      email: localProfile.email || user.email || "",
      pronouns: localProfile.pronouns || "",
      bio: localProfile.bio || "",
      profileImage: localProfile.profileImage || "",
      colorGroup: localProfile.color || "",
      surveyAnswers: localProfile.answers || []
    });

    const profile = await apiFetch(`/api/users/me${toQuery({ uid: user.uid })}`);

    setText("username", profile.name, "Postd User");
    setText("user-pronouns", profile.pronouns, "Pronouns not set");
    setText("user-bio", profile.bio, "Bio not set");
    setValue("fname", profile.name);
    setValue("email", profile.email);
    setImage("profileImage", profile.profileImage);

    const activity = await apiFetch(`/api/activity${toQuery({ uid: user.uid })}`);
    renderActivity(activity);
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
});
