function noteMarkup(post, currentUserId) {
  const liked = post.likedByMe;
  const bookmarked = post.bookmarkedByMe;
  const mine = post.authorUid === currentUserId;

  return `
    <article
      class="postIt ${post.noteColor || "blue"} ${mine ? "mine" : ""}"
      data-post-id="${post.id}"
      style="left:${post.posX}px;top:${post.posY}px;transform:rotate(${post.rotation}deg);"
    >
      <div class="postIt-pin"></div>
      <div class="postIt-body">
        <p class="xt-small-text postIt-meta">${post.authorName || "Postd User"}</p>
        <h5>${post.title}</h5>
        <p>${post.content}</p>
      </div>
      <div class="like-save postIt-actions">
        <button type="button" data-action="like" aria-label="Like note">
          <span class="material-icons-outlined">${liked ? "favorite" : "favorite_border"}</span>
          <span class="postIt-count">${post.likeCount}</span>
        </button>
        <button type="button" data-action="bookmark" aria-label="Bookmark note">
          <span class="material-icons-outlined">${bookmarked ? "bookmark" : "bookmark_border"}</span>
        </button>
      </div>
    </article>
  `;
}

export function displayPosts({ posts, currentUserId, onLike, onBookmark, onMove }) {
  const board = document.getElementById("board");

  if (!board) {
    return;
  }

  board.innerHTML = posts.map((post) => noteMarkup(post, currentUserId)).join("");

  board.querySelectorAll(".postIt").forEach((note) => {
    const postId = Number(note.dataset.postId);

    note.querySelector('[data-action="like"]')?.addEventListener("click", (event) => {
      event.stopPropagation();
      onLike(postId);
    });

    note.querySelector('[data-action="bookmark"]')?.addEventListener("click", (event) => {
      event.stopPropagation();
      onBookmark(postId);
    });

    attachDrag(note, board, (position) => onMove(postId, position));
  });
}

function attachDrag(element, container, onDrop) {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;

  const onPointerMove = (event) => {
    if (!dragging) {
      return;
    }

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const maxX = Math.max(container.clientWidth - element.offsetWidth, 0);
    const maxY = Math.max(container.clientHeight - element.offsetHeight, 0);
    const nextX = Math.max(0, Math.min(originX + dx, maxX));
    const nextY = Math.max(0, Math.min(originY + dy, maxY));

    element.style.left = `${nextX}px`;
    element.style.top = `${nextY}px`;
  };

  const onPointerUp = async () => {
    if (!dragging) {
      return;
    }

    dragging = false;
    element.classList.remove("dragging");
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerUp);

    await onDrop({
      posX: parseInt(element.style.left, 10) || 0,
      posY: parseInt(element.style.top, 10) || 0
    });
  };

  element.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) {
      return;
    }

    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    originX = parseInt(element.style.left, 10) || 0;
    originY = parseInt(element.style.top, 10) || 0;

    element.classList.add("dragging");
    element.setPointerCapture?.(event.pointerId);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
  });
}
