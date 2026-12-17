
const { createClient } = supabase;

const db = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");

const loginSection = document.getElementById("loginSection");
const registerSection = document.getElementById("registerSection");

const loginMessage = document.getElementById("loginMessage");
const registerMessage = document.getElementById("registerMessage");

let captchaCode = "";

function normalizePhone(value) {
  let phone = value.replace(/\D/g, "");

  if (phone.startsWith("63")) phone = phone.slice(2);
  if (phone.startsWith("0")) phone = phone.slice(1);

  if (!/^9\d{9}$/.test(phone)) {
    throw new Error("Enter a valid Philippine mobile number.");
  }

  return phone;
}

function internalIdentifier(phone) {
  return `${phone}@alphareturn.invalid`;
}

function generateCaptcha() {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  captchaCode = "";

  for (let i = 0; i < 5; i++) {
    captchaCode += characters[
      Math.floor(Math.random() * characters.length)
    ];
  }

  document.getElementById("captchaText").textContent = captchaCode;
}

document.getElementById("refreshCaptcha")
  .addEventListener("click", generateCaptcha);

document.getElementById("showRegister")
  .addEventListener("click", (event) => {
    event.preventDefault();
    loginSection.hidden = true;
    registerSection.hidden = false;
    loginMessage.textContent = "";
    generateCaptcha();
  });

document.getElementById("showLogin")
  .addEventListener("click", (event) => {
    event.preventDefault();
    registerSection.hidden = true;
    loginSection.hidden = false;
    registerMessage.textContent = "";
  });

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginMessage.textContent = "Logging in...";

  try {
    const phone = normalizePhone(
      document.getElementById("loginPhone").value
    );

    const password =
      document.getElementById("loginPassword").value;

    const { data, error } = await db.auth.signInWithPassword({
      email: internalIdentifier(phone),
      password
    });

    if (error) throw error;

    loginMessage.textContent = "Login successful!";
    console.log("Logged in:", data.user.id);

  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  registerMessage.textContent = "Creating account...";

  try {
    const phone = normalizePhone(
      document.getElementById("registerPhone").value
    );

    const password =
      document.getElementById("registerPassword").value;

    const confirmPassword =
      document.getElementById("confirmPassword").value;

    const answer =
      document.getElementById("captchaAnswer").value
        .trim()
        .toUpperCase();

    if (password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }

    if (password !== confirmPassword) {
      throw new Error("Passwords do not match.");
    }

    if (answer !== captchaCode) {
      generateCaptcha();
      throw new Error("Incorrect CAPTCHA. Try again.");
    }

    const { data, error } = await db.auth.signUp({
      email: internalIdentifier(phone),
      password,
      options: {
        data: {
          phone_number: phone
        }
      }
    });

    if (error) throw error;

    if (!data.user || !data.session) {
      throw new Error(
        "Account created or pending. Check Supabase email confirmation settings."
      );
    }

    const { error: profileError } = await db
      .from("profiles")
      .update({ username: phone })
      .eq("id", data.user.id);

    if (profileError) {
      console.error("Profile update:", profileError.message);
      registerMessage.textContent =
        "Account created, but profile setup needs attention.";
      return;
    }

    registerMessage.textContent =
      "Account created successfully! You can now log in.";

    registerForm.reset();
    generateCaptcha();

  } catch (error) {
    registerMessage.textContent = error.message;
    generateCaptcha();
  }
});

generateCaptcha();

console.log("AlphaReturn authentication initialized.");
