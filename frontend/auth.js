/* ==========================================================
   Login / Sign Up (UI + validation)

   The forms are fully working on the front end. The two
   functions below, signUpUser() and loginUser(), are the only
   places that need a real auth provider (Firebase, Supabase
   or your own API). Until they are connected they return an
   error so nobody is "logged in" without real verification.
========================================================== */

(function () {

    "use strict";

    const $ = (id) => document.getElementById(id);

    /* ---------- Connect your auth provider here ---------- */

    async function signUpUser({ name, email, password }) {
        throw new Error("Sign up is not connected to a server yet.");
    }

    async function loginUser({ email, password }) {
        throw new Error("Login is not connected to a server yet.");
    }

    /* ---------- Helpers ---------- */

    const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    const passwordOk = (v) => v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v);

    function showError(box, message) {
        box.textContent = message;
        box.classList.remove("d-none");
    }

    function clearErrors(form, box) {
        box.classList.add("d-none");
        form.querySelectorAll(".is-invalid").forEach((el) => el.classList.remove("is-invalid"));
    }

    function mark(input) {
        input.classList.add("is-invalid");
        input.focus();
    }

    function setBusy(button, busy, label) {
        button.disabled = busy;
        button.textContent = busy ? "Please wait..." : label;
    }

    function closeModal(id) {
        const el = $(id);
        const instance = bootstrap.Modal.getInstance(el);
        if (instance) instance.hide();
    }

    /* ---------- Logged-in state in the navbar ---------- */

    window.setLoggedInUser = function (user) {
        const loggedIn = Boolean(user);
        $("authButtons").classList.toggle("d-none", loggedIn);
        $("userMenu").classList.toggle("d-none", !loggedIn);
        $("userName").textContent = loggedIn ? (user.name || user.email) : "";
    };

    $("logoutBtn").addEventListener("click", () => window.setLoggedInUser(null));

    /* ---------- Show / hide password ---------- */

    document.querySelectorAll(".toggle-pass").forEach((btn) => {
        btn.addEventListener("click", () => {
            const input = $(btn.dataset.target);
            const show = input.type === "password";
            input.type = show ? "text" : "password";
            btn.querySelector("i").className = show ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
        });
    });

    /* ---------- Switch between the two modals ---------- */

    document.querySelectorAll("[data-switch]").forEach((link) => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const from = link.closest(".modal");
            const to = $(link.dataset.switch);
            from.addEventListener("hidden.bs.modal", () => {
                bootstrap.Modal.getOrCreateInstance(to).show();
            }, { once: true });
            bootstrap.Modal.getInstance(from).hide();
        });
    });

    /* ---------- Login form ---------- */

    $("loginForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const form = e.target;
        const box = $("loginError");
        clearErrors(form, box);

        const email = $("loginEmail").value.trim();
        const password = $("loginPassword").value;

        if (!emailOk(email)) { showError(box, "Please enter a valid email address."); return mark($("loginEmail")); }
        if (!password) { showError(box, "Please enter your password."); return mark($("loginPassword")); }

        const btn = $("loginSubmit");
        setBusy(btn, true, "Login");
        try {
            const user = await loginUser({ email, password });
            window.setLoggedInUser(user);
            form.reset();
            closeModal("loginModal");
        } catch (err) {
            showError(box, err.message || "Login failed.");
        } finally {
            setBusy(btn, false, "Login");
        }
    });

    /* ---------- Sign up form ---------- */

    $("signupForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const form = e.target;
        const box = $("signupError");
        clearErrors(form, box);

        const name = $("signupName").value.trim();
        const email = $("signupEmail").value.trim();
        const password = $("signupPassword").value;
        const confirm = $("signupConfirm").value;

        if (name.length < 2) { showError(box, "Please enter your full name."); return mark($("signupName")); }
        if (!emailOk(email)) { showError(box, "Please enter a valid email address."); return mark($("signupEmail")); }
        if (!passwordOk(password)) { showError(box, "Password needs at least 8 characters, with a letter and a number."); return mark($("signupPassword")); }
        if (password !== confirm) { showError(box, "Passwords do not match."); return mark($("signupConfirm")); }

        const btn = $("signupSubmit");
        setBusy(btn, true, "Create account");
        try {
            const user = await signUpUser({ name, email, password });
            window.setLoggedInUser(user);
            form.reset();
            closeModal("signupModal");
        } catch (err) {
            showError(box, err.message || "Sign up failed.");
        } finally {
            setBusy(btn, false, "Create account");
        }
    });

})();
