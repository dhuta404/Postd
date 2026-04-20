import { auth, db } from "./firebase.js";
import { doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/12.10.0/firebase-firestore.js";
import { syncCurrentUser } from "./userSync.js";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function saveProfile(user, payload) {
  await setDoc(doc(db, "users", user.uid), payload, { merge: true });
  await syncCurrentUser({
    email: user.email || "",
    ...payload
  });
}

function initSetupFlow(user, existingProfile) {
  const form = document.getElementById("setupForm");

  if (!form) {
    return;
  }

  const steps = ["one", "two", "three", "four"];
  const editTargets = {
    "username-edit": 0,
    "photo-edit": 1,
    "bio-edit": 2,
    "pronoun-edit": 2
  };

  const usernameInput = document.getElementById("username");
  const bioInput = document.getElementById("bio");
  const pronounsInput = document.getElementById("pronouns");
  const imageUpload = document.getElementById("imageUpload");
  const profileImage = document.getElementById("profileImage");
  const navLeft = document.getElementById("navLeft");
  const navRight = document.getElementById("navRight");
  const navLeftBtn = navLeft?.parentElement;
  const navRightBtn = navRight?.parentElement;
  const stepInfo = document.getElementById("stepInfo");
  const summaryUsername = document.getElementById("username-val");
  const summaryPhoto = document.getElementById("photo-val");
  const summaryBio = document.getElementById("bio-val");
  const summaryPronouns = document.getElementById("pronoun-val");

  let selectedImage = existingProfile.profileImage || "";
  let currentStep = 0;

  usernameInput.value = existingProfile.name || "";
  bioInput.value = existingProfile.bio || "";
  pronounsInput.value = existingProfile.pronouns || "";

  if (selectedImage) {
    profileImage.src = selectedImage;
  }

  function updateSummary() {
    summaryUsername.textContent = usernameInput.value.trim() || "Not set";
    summaryBio.textContent = bioInput.value.trim() || "Not set";
    summaryPronouns.textContent = pronounsInput.value.trim() || "Not set";
    summaryPhoto.textContent = selectedImage ? "Profile image ready" : "No image selected";
  }

  function showStep(index) {
    currentStep = index;
    steps.forEach((stepId, stepIndex) => {
      const section = document.getElementById(stepId);
      if (section) {
        section.style.display = stepIndex === index ? "block" : "none";
      }
    });

    if (stepInfo) {
      stepInfo.textContent = `Step ${index + 1} of ${steps.length}`;
    }

    if (navLeft) {
      navLeftBtn.disabled = index === 0;
    }

    if (navRight) {
      navRightBtn.disabled = index === steps.length - 1;
    }

    if (index === 3) {
      updateSummary();
    }
  }

  profileImage?.addEventListener("click", () => imageUpload?.click());

  imageUpload?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    selectedImage = await readFileAsDataUrl(file);
    profileImage.src = selectedImage;
    updateSummary();
  });

  navLeftBtn?.addEventListener("click", () => {
    if (currentStep > 0) {
      showStep(currentStep - 1);
    }
  });

  navRightBtn?.addEventListener("click", () => {
    if (currentStep < steps.length - 1) {
      showStep(currentStep + 1);
    }
  });

  Object.entries(editTargets).forEach(([buttonId, stepIndex]) => {
    document.getElementById(buttonId)?.addEventListener("click", () => {
      showStep(stepIndex);
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const payload = {
      name: usernameInput.value.trim() || existingProfile.name || "Postd user",
      bio: bioInput.value.trim(),
      pronouns: pronounsInput.value.trim(),
      profileImage: selectedImage,
      email: user.email || existingProfile.email || ""
    };

    try {
      await saveProfile(user, payload);
      window.showNotification?.("Profile saved.");
      window.location.href = "/pages/bulletinboard.html";
    } catch (error) {
      window.showNotification?.(error.message, "error");
    }
  });

  showStep(0);
}

function initProfilePhotoUpload(user, existingProfile) {
  const fileInput = document.getElementById("image");
  const imageNode = document.getElementById("profileImage");

  if (!fileInput || !imageNode || document.getElementById("setupForm")) {
    return;
  }

  if (existingProfile.profileImage) {
    imageNode.src = existingProfile.profileImage;
  }

  imageNode.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    try {
      const profileImage = await readFileAsDataUrl(file);
      imageNode.src = profileImage;
      await saveProfile(user, {
        name: existingProfile.name || user.email?.split("@")[0] || "Postd user",
        email: user.email || existingProfile.email || "",
        pronouns: existingProfile.pronouns || "",
        bio: existingProfile.bio || "",
        profileImage
      });
      window.showNotification?.("Profile photo updated.");
    } catch (error) {
      window.showNotification?.(error.message, "error");
    }
  });
}

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    return;
  }

  const snap = await getDoc(doc(db, "users", user.uid));
  const existingProfile = snap.exists() ? snap.data() : {};

  initSetupFlow(user, existingProfile);
  initProfilePhotoUpload(user, existingProfile);
});
