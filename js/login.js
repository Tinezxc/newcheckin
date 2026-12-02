document.addEventListener('DOMContentLoaded', () => {

    const form = document.getElementById('loginForm');
    const loginBtn = document.getElementById('loginBtn');
    const idInput = document.getElementById('registration-id');
    const pwInput = document.getElementById('password');
    const alertBox = document.getElementById('loginAlert');
    const card = document.getElementById('loginCard');

    const DASHBOARDS = {
        client: 'client-dashboard.html',
        staff: 'staff-dashboard.html',
        admin: 'admin-dashboard.html'
    };

    // Exact staff roles stored in profiles.role (see staff-roles.sql)
    const STAFF_ROLES = ['front-desk', 'housekeeping', 'maintenance', 'manager'];
    const ROLE_CACHE_KEY = 'haven_role_cache';
    const LOGIN_CHALLENGE_KEY = 'haven_login_challenge';
    const LOGIN_EMAIL_KEY = 'haven_login_email_masked';
    const LOGIN_NEXT_KEY = 'haven_login_next';
    const LOGIN_FUNCTION = 'dynamic-responder';
    const MAX_TRIES = 5;
    const LOCK_SECONDS = 30;
    let failedTries = 0;
    let lockedUntil = 0;

    /* ==========================================
       HELPERS: lock-out, friendly errors, routing
       ========================================== */
    function isLocked() { return Date.now() < lockedUntil; }

    function registerFailure() {
        failedTries += 1;
        if (failedTries >= MAX_TRIES) {
            lockedUntil = Date.now() + LOCK_SECONDS * 1000;
            failedTries = 0;
        }
    }

    function friendlyAuthError(err) {
        const msg = String((err && err.message) || '').toLowerCase();
        const code = String((err && err.code) || '').toLowerCase();
        if (code === 'invalid_credentials' || msg.includes('invalid login')) {
            return 'Incorrect email or password.';
        }
        if (code === 'email_not_confirmed' || msg.includes('email not confirmed') || msg.includes('not confirmed')) {
            return 'Please verify your email first. Open the 6-digit code sent during registration.';
        }
        if (msg.includes('banned') || msg.includes('suspended')) {
            return 'This account has been suspended. Please contact an administrator.';
        }
        if (msg.includes('rate') || msg.includes('too many')) {
            return 'Too many attempts. Please wait a minute and try again.';
        }
        if (msg.includes('network') || msg.includes('fetch')) {
            return 'Could not reach the server. Check your connection and try again.';
        }
        return 'Could not sign in' + (err && err.message ? ' (' + err.message + ')' : '') + '. Please try again.';
    }

    function loginActionError(result) {
        const code = String(result?.code || '').toLowerCase();
        switch (code) {
            case 'invalid_credentials':
                return 'Incorrect email or password.';
            case 'email_not_confirmed':
                return 'Please complete the email verification from your registration first.';
            case 'email_rate_limited':
                return 'Too many attempts or emails. Please wait a few minutes and try again.';
            case 'account_profile_unavailable':
                return 'We could not load your CMDI account. Please contact CMDI staff.';
            case 'account_inactive':
                return 'This account is inactive, expired, or suspended. Please contact CMDI staff.';
            case 'registration_not_verified':
                return 'Your registration is not yet verified. Please complete the registration email OTP first.';
            case 'role_not_authorized':
                return 'This account does not have an authorized CMDI role. Please contact CMDI staff.';
            case 'send_failed':
                return 'We could not send your login code. Please try again in a moment.';
            case 'too_many_sends':
                return 'You have requested too many login codes. Please try again later.';
            default:
                return result?.error || 'Could not sign in. Please try again.';
        }
    }

    // Only allow returning to one of our own staff pages (e.g. ?next=staff-rooms.html)
    function safeNextPage() {
        const next = new URLSearchParams(window.location.search).get('next') || '';
        return /^staff-[a-z]+\.html$/.test(next) ? next : null;
    }

    function cacheRole(userId, role) {
        try { localStorage.setItem(ROLE_CACHE_KEY, JSON.stringify({ uid: userId, role: role })); } catch (e) { /* ignore */ }
    }

    function getDestination(role) {
        const r = String(role || 'client').toLowerCase().trim();
        if (STAFF_ROLES.includes(r)) return safeNextPage() || DASHBOARDS.staff;
        if (r === 'admin' || r === 'super-admin' || r === 'support-admin') return DASHBOARDS.admin;
        return DASHBOARDS.client;
    }

    /* ==========================================
       VALIDATION
       ========================================== */
    const rules = {
        'registration-id': {
            pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
            messages: { required: 'Email address is required.', pattern: 'Please enter a valid email address.' }
        },
        'password': {
            messages: { required: 'Password is required.' }
        }
    };

    function showError(fieldId, message) {
        const group = document.getElementById(fieldId)?.closest('.form-group');
        const err = document.querySelector(`[data-error-for="${fieldId}"]`);
        if (group) group.classList.add('error');
        if (err) err.textContent = message || '';
    }
    function clearError(fieldId) {
        const group = document.getElementById(fieldId)?.closest('.form-group');
        const err = document.querySelector(`[data-error-for="${fieldId}"]`);
        if (group) group.classList.remove('error');
        if (err) err.textContent = '';
    }
    function hideAlert() { if (alertBox) { alertBox.hidden = true; alertBox.textContent = ''; } }
    function showAlert(message) { if (alertBox) { alertBox.textContent = message; alertBox.hidden = false; } }

    function validateField(fieldId) {
        const rule = rules[fieldId];
        const input = document.getElementById(fieldId);
        if (!rule || !input) return true;
        const value = fieldId === 'password' ? input.value : input.value.trim();
        if (!value) { showError(fieldId, rule.messages.required); return false; }
        if (rule.pattern && !rule.pattern.test(value)) { showError(fieldId, rule.messages.pattern); return false; }
        clearError(fieldId);
        return true;
    }

    function validateForm() {
        let firstInvalid = null;
        Object.keys(rules).forEach((fieldId) => {
            if (!validateField(fieldId) && !firstInvalid) firstInvalid = document.getElementById(fieldId);
        });
        if (firstInvalid) firstInvalid.focus();
        return !firstInvalid;
    }

    Object.keys(rules).forEach((fieldId) => {
        const input = document.getElementById(fieldId);
        if (!input) return;
        input.addEventListener('blur', () => validateField(fieldId));
        input.addEventListener('input', () => {
            hideAlert();
            const group = input.closest('.form-group');
            if (group && group.classList.contains('error')) validateField(fieldId);
        });
    });

    document.querySelectorAll('.toggle-pw').forEach((btn) => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            btn.classList.toggle('is-visible', show);
        });
    });

    function shake() {
        if (!card) return;
        card.classList.add('shake');
        setTimeout(() => card.classList.remove('shake'), 400);
    }

    /* ==========================================
       ROLE-BASED SIGN IN
       All accounts: registration email OTP must already be completed.
       Client: password login only.
       Staff/Admin: password + Login OTP.
       The Edge Function validates the role server-side before choosing a flow.
       ========================================== */
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideAlert();

        if (isLocked()) {
            const secs = Math.ceil((lockedUntil - Date.now()) / 1000);
            showAlert('Too many attempts. Please wait ' + secs + ' seconds and try again.');
            shake();
            return;
        }
        if (!validateForm()) { shake(); return; }
        if (!window.supabaseClient) {
            showAlert('The authentication service is not ready. Refresh the page and try again.');
            return;
        }

        const label = loginBtn?.querySelector('.btn-label');
        const spinner = loginBtn?.querySelector('.btn-spinner');
        const setLoading = (on) => {
            if (loginBtn) loginBtn.disabled = on;
            if (label) label.hidden = on;
            if (spinner) spinner.hidden = !on;
        };

        setLoading(true);
        try {
            const email = idInput.value.trim().toLowerCase();
            const password = pwInput.value;
            const supabase = window.supabaseClient;

            // Clear any abandoned challenge and any old local session before starting
            // a new login. Staff sessions are created only after successful Login OTP.
            sessionStorage.removeItem(LOGIN_CHALLENGE_KEY);
            sessionStorage.removeItem(LOGIN_EMAIL_KEY);
            sessionStorage.removeItem(LOGIN_NEXT_KEY);
            try { await supabase.auth.signOut({ scope: 'local' }); } catch (signOutError) {
                console.warn('Could not clear a previous local session before login:', signOutError);
            }

            const { data: result, error: functionError } = await supabase.functions.invoke(LOGIN_FUNCTION, {
                body: { action: 'start_login', email, password }
            });

            if (functionError || !result) {
                registerFailure();
                console.error('Role-based login request failed:', functionError);
                showAlert('Could not reach the login service. Check your connection and try again.');
                shake();
                return;
            }

            if (result.ok !== true) {
                if (['invalid_credentials', 'email_rate_limited'].includes(String(result.code || ''))) {
                    registerFailure();
                }
                console.warn('Login was rejected:', result.code || result.error || 'Unknown response');
                showAlert(loginActionError(result));
                shake();
                return;
            }

            failedTries = 0;

            // CLIENT: the server returns the password-auth session only after it has
            // confirmed active status, verified registration, and confirmed email.
            if (result.flow === 'client') {
                if (!result.access_token || !result.refresh_token) {
                    showAlert('The login service did not return a valid client session. Please try again.');
                    return;
                }

                const { error: sessionError } = await supabase.auth.setSession({
                    access_token: result.access_token,
                    refresh_token: result.refresh_token
                });

                if (sessionError) {
                    console.error('Client session setup failed:', sessionError);
                    await supabase.auth.signOut({ scope: 'local' });
                    showAlert('Your password was accepted, but we could not complete sign-in. Please try again.');
                    return;
                }

                const { data: userData, error: userError } = await supabase.auth.getUser();
                if (userError || !userData?.user?.id) {
                    console.error('Client session confirmation failed:', userError);
                    await supabase.auth.signOut({ scope: 'local' });
                    showAlert('We could not confirm your account session. Please sign in again.');
                    return;
                }

                cacheRole(userData.user.id, 'client');
                window.location.replace(DASHBOARDS.client);
                return;
            }

            // STAFF / ADMIN: no browser session exists yet. Store only the opaque
            // challenge ID and move to the shared OTP page.
            if (result.flow === 'login_otp' && result.challenge_id) {
                try {
                    sessionStorage.setItem(LOGIN_CHALLENGE_KEY, result.challenge_id);
                    sessionStorage.setItem(LOGIN_EMAIL_KEY, result.masked_email || 'your registered email');
                    sessionStorage.setItem(LOGIN_NEXT_KEY, safeNextPage() || '');
                } catch (storageError) {
                    console.error('Could not save the login challenge:', storageError);
                    showAlert('Your login code was sent, but this browser could not save the verification step. Please enable session storage and try again.');
                    return;
                }

                window.location.replace('verify-otp.html?flow=login');
                return;
            }

            console.error('Unexpected role-based login response:', result);
            showAlert('The login service returned an unexpected response. Please try again.');
        } catch (err) {
            console.error('Role-based sign-in error:', err);
            showAlert(friendlyAuthError(err));
            shake();
        } finally {
            setLoading(false);
        }
    });

    /* ==========================================
       FORGOT PASSWORD LOGIC
       ========================================== */
    window.handleSubmit = async function(event) {
        event.preventDefault();
        const resetBtn = event.target.querySelector('button[type="submit"]');
        const originalBtnText = resetBtn.textContent;
        const emailInput = document.getElementById('reset-email');
        const email = emailInput.value.trim();

        if (!email) { alert("Please enter your email address."); return; }

        resetBtn.disabled = true;
        resetBtn.textContent = "Sending...";

        try {
            const { data, error } = await window.supabaseClient.auth.resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/update-password.html`
            });

            if (error) throw error;
            alert("Password reset link sent! Check your email.");
            document.getElementById('forgotModal').classList.remove('active');
            emailInput.value = '';
        } catch (err) {
            console.error('Reset error:', err);
            alert(err.message || 'Error sending reset email.');
        } finally {
            resetBtn.disabled = false;
            resetBtn.textContent = originalBtnText;
        }
    };

    /* ==========================================
       SHAKE ANIMATION
       ========================================== */
    if (!document.getElementById('loginShakeCSS')) {
        const style = document.createElement('style');
        style.id = 'loginShakeCSS';
        style.textContent = `
            @keyframes haven-shake {
                0%, 100% { transform: translateX(0); }
                20% { transform: translateX(-6px); }
                40% { transform: translateX(6px); }
                60% { transform: translateX(-4px); }
                80% { transform: translateX(4px); }
            }
            .login-card.shake { animation: haven-shake 0.4s ease; }
        `;
        document.head.appendChild(style);
    }
});