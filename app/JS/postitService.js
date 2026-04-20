import { apiFetch, toQuery } from "./api.js";
import { auth } from "./firebase.js";

export function getPosts() {
  return apiFetch(`/api/bulletins${toQuery({ uid: auth.currentUser?.uid })}`);
}

export function createPost(post) {
  return apiFetch("/api/bulletins", {
    method: "POST",
    body: post
  });
}

export function toggleLike(postId) {
  return apiFetch(`/api/bulletins/${postId}/like`, {
    method: "POST"
  });
}

export function toggleBookmark(postId) {
  return apiFetch(`/api/bulletins/${postId}/bookmark`, {
    method: "POST"
  });
}

export function updatePostPosition(postId, position) {
  return apiFetch(`/api/bulletins/${postId}/position`, {
    method: "PATCH",
    body: position
  });
}
