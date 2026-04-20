import { auth } from "./firebase.js";
import { createPost, getPosts, toggleBookmark, toggleLike, updatePostPosition } from "./postitService.js";
import { displayPosts } from "./bulletin.js";
import { syncCurrentUser } from "./userSync.js";

let currentUserId = "";

async function loadPosts() {
  try {
    const posts = await getPosts();
    displayPosts({
      posts,
      currentUserId,
      onLike: handleLike,
      onBookmark: handleBookmark,
      onMove: handleMove
    });
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
}

function toggleForm() {
  const form = document.getElementById("postForm");

  if (!form) {
    return;
  }

  form.style.display = form.style.display === "none" ? "block" : "none";
}

async function submitPost(event) {
  event.preventDefault();

  const title = document.getElementById("postTitle")?.value.trim();
  const content = document.getElementById("postContent")?.value.trim();

  if (!currentUserId) {
    window.showNotification?.("Please sign in to post on the board.", "error");
    return;
  }

  if (!title || !content) {
    window.showNotification?.("Please add both a title and a note.", "error");
    return;
  }

  try {
    await createPost({ title, content });
    document.getElementById("postTitle").value = "";
    document.getElementById("postContent").value = "";
    document.getElementById("postForm").style.display = "none";
    await loadPosts();
    window.showNotification?.("Sticker posted to the board.");
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
}

async function handleLike(postId) {
  try {
    await toggleLike(postId);
    await loadPosts();
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
}

async function handleBookmark(postId) {
  try {
    await toggleBookmark(postId);
    await loadPosts();
    window.showNotification?.("Saved to Activity.");
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
}

async function handleMove(postId, position) {
  try {
    await updatePostPosition(postId, position);
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
}

document.getElementById("addPostBtn")?.addEventListener("click", toggleForm);
document.getElementById("postSubmit")?.addEventListener("click", submitPost);

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    window.showNotification?.("Sign in to interact with the bulletin board.", "error");
    await loadPosts();
    return;
  }

  try {
    await syncCurrentUser();
    currentUserId = user.uid;
    await loadPosts();
  } catch (error) {
    window.showNotification?.(error.message, "error");
  }
});
