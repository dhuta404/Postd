import { logoutUser } from "./auth.js";

const body = document.body;
const toggle = document.querySelector(".toggle");
const subMenu = document.getElementById("subMenu");

function initThemeToggle() {
  if (!toggle) {
    return;
  }

  const savedMode = localStorage.getItem("mode");

  if (savedMode === "dark") {
    body.classList.add("dark");
    toggle.classList.add("active");
  }

  toggle.addEventListener("click", () => {
    body.classList.toggle("dark");
    toggle.classList.toggle("active");
    localStorage.setItem("mode", body.classList.contains("dark") ? "dark" : "light");
  });
}

function initTabs() {
  const tabs = document.querySelectorAll("[data-tab-target]");
  const tabContents = document.querySelectorAll("[data-tab-content]");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = document.querySelector(tab.dataset.tabTarget);

      if (!target) {
        return;
      }

      tabs.forEach((item) => item.classList.remove("active"));
      tabContents.forEach((section) => section.classList.remove("active"));

      tab.classList.add("active");
      target.classList.add("active");
    });
  });
}

function toggleMenu() {
  if (subMenu) {
    subMenu.classList.toggle("open-menu");
  }
}

window.showNotification = (message, type = "success") => {
  const notification = document.createElement("div");
  notification.className = `notification ${type}`;
  notification.textContent = message;

  document.body.appendChild(notification);

  setTimeout(() => {
    notification.remove();
  }, 3000);
};

window.toggleMenu = toggleMenu;

document.addEventListener("DOMContentLoaded", () => {
  initThemeToggle();
  initTabs();

  const logoutBtn = document.querySelector(".logout-btn");

  if (logoutBtn) {
    logoutBtn.addEventListener("click", (event) => {
      event.preventDefault();
      logoutUser();
    });
  }
});
