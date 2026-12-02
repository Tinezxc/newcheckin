/* ==========================================================
   HAVEN — Register page (Supabase)
   No Trainee / Guest ID field or Registration ID metadata.
   ========================================================== */
document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    const form = document.getElementById('registerForm');
    const checkinInput = document.getElementById('checkin');
    const registerBtn = document.getElementById('registerBtn');

    if (!form) {
        console.error('[CMDI Registration] #registerForm was not found.');
        return;
    }

    /* ==========================================
       1) CHECK-IN DATE — smart input behaviour
       ========================================== */
    function formatDisplay(dateStr) {
        if (!dateStr) return '';

        const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
        if (iso) return `${iso[2]}/${iso[3]}/${iso[1]}`;

        return dateStr;
    }

    function toIsoDate(value) {
        if (!value) return null;

        // Native date input value.
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

        // Display format: MM/DD/YYYY.
        const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
        if (!match) return null;

        const month = Number(match[1]);
        const day = Number(match[2]);
        const year = Number(match[3]);
        const date = new Date(Date.UTC(year, month - 1, day));

        if (
            date.getUTCFullYear() !== year ||
            date.getUTCMonth() !== month - 1 ||
            date.getUTCDate() !== day
        ) {
            return null;
        }

        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }

    if (checkinInput) {
        checkinInput.type = 'text';
        checkinInput.placeholder = 'MM/DD/YYYY';

        checkinInput.addEventListener('focus', () => {
            const current = checkinInput.value;
            if (current) {
                const parts = current.split('/');
                if (parts.length === 3) {
                    checkinInput.value = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
                }
            }

            checkinInput.type = 'date';
            if (typeof checkinInput.showPicker === 'function') {
                try { checkinInput.showPicker(); } catch (_) { /* Browser may block picker. */ }
            }
        });

        checkinInput.addEventListener('blur', () => {
            const value = checkinInput.value;
            checkinInput.type = 'text';
            checkinInput.value = formatDisplay(value);
        });
    }

    /* ==========================================
       2) CAPITALIZATION
       ========================================== */
    const capFields = ['fullname', 'institution', 'branch', 'unit', 'address'];

    function capitalizeFirst(value) {
        const text = value.replace(/^\s+/, '');
        return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
    }

    function capitalizeWords(value) {
        return value
            .replace(/^\s+/, '')
            .toLowerCase()
            .replace(/(^|[\s'-])([a-z])/g, (match, separator, character) => separator + character.toUpperCase());
    }

    function formatCase(fieldId, value) {
        return fieldId === 'fullname'
            ? capitalizeWords(value)
            : capitalizeFirst(value);
    }

    capFields.forEach((fieldId) => {
        const input = document.getElementById(fieldId);
        if (!input) return;

        input.addEventListener('input', () => {
            const start = input.selectionStart;
            const end = input.selectionEnd;
            input.value = formatCase(fieldId, input.value);

            if (typeof start === 'number' && typeof end === 'number') {
                input.setSelectionRange(start, end);
            }
        });

        input.addEventListener('blur', () => {
            input.value = formatCase(fieldId, input.value).trim();
        });
    });

    /* ==========================================
       3) PASSWORD STRENGTH
       ========================================== */
    function getPasswordError(password) {
        if (password.length < 8) return 'Password must be at least 8 characters.';
        if (/\s/.test(password)) return 'Password cannot contain spaces.';
        if (!/[a-z]/.test(password)) return 'Add at least one lowercase letter.';
        if (!/[A-Z]/.test(password)) return 'Add at least one uppercase letter.';
        if (!/\d/.test(password)) return 'Add at least one number.';
        if (!/[^A-Za-z0-9]/.test(password)) return 'Add at least one special character (e.g. ! @ # $).';
        if (/(.)\1\1/.test(password)) return 'Avoid repeating the same character 3 times in a row.';
        if (/password|qwerty|123456|abc123|letmein|admin/i.test(password)) {
            return 'Password is too common. Choose something less predictable.';
        }
        return '';
    }

    function getStrengthLevel(password) {
        if (!password) return 0;

        let score = 0;
        if (password.length >= 8) score++;
        if (password.length >= 12) score++;
        if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
        if (/\d/.test(password)) score++;
        if (/[^A-Za-z0-9]/.test(password)) score++;

        if (getPasswordError(password)) return Math.max(1, Math.min(score, 2));
        return score >= 5 ? 4 : 3;
    }

    /* ==========================================
       4) FIELD VALIDATION
       Trainee / Guest ID validation removed.
       ========================================== */
    const rules = {
        fullname: {
            required: true,
            minLength: 2,
            messages: {
                required: 'Full name is required.',
                minLength: 'Please enter your full name.'
            }
        },
        email: {
            required: true,
            pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
            messages: {
                required: 'Email address is required.',
                pattern: 'Please enter a valid email address.'
            }
        },
        institution: {
            required: true,
            messages: { required: 'Institution is required.' }
        },
        branch: {
            required: true,
            messages: { required: 'Branch is required.' }
        },
        unit: {
            required: true,
            messages: { required: 'Unit is required.' }
        },
        contact: {
            required: true,
            pattern: /^[\d\s+\-()]{7,}$/,
            messages: {
                required: 'Contact number is required.',
                pattern: 'Please enter a valid phone number.'
            }
        },
        address: {
            required: true,
            messages: { required: 'Address is required.' }
        },
        sex: {
            required: true,
            validate: (value) => ['Male', 'Female'].includes(value) || 'Please select Male or Female.',
            messages: { required: 'Sex is required.' }
        },
        checkin: {
            required: true,
            validate: (value) => Boolean(toIsoDate(value)),
            messages: {
                required: 'Check-in date is required.',
                validate: 'Please enter a valid date in MM/DD/YYYY format.'
            }
        },
        password: {
            required: true,
            validate: (value) => getPasswordError(value) || true,
            messages: { required: 'Password is required.' }
        },
        'confirm-password': {
            required: true,
            matchField: 'password',
            messages: {
                required: 'Please confirm your password.',
                matchField: 'Passwords do not match.'
            }
        }
    };

    function showError(fieldId, message) {
        const input = document.getElementById(fieldId);
        const group = input?.closest('.form-group');
        const errorElement = document.querySelector(`[data-error-for="${fieldId}"]`);
        if (group) group.classList.add('error');
        if (errorElement) errorElement.textContent = message || '';
    }

    function clearError(fieldId) {
        const input = document.getElementById(fieldId);
        const group = input?.closest('.form-group');
        const errorElement = document.querySelector(`[data-error-for="${fieldId}"]`);
        if (group) group.classList.remove('error');
        if (errorElement) errorElement.textContent = '';
    }

    function clearAllErrors() {
        document.querySelectorAll('.form-group').forEach((group) => group.classList.remove('error'));
        document.querySelectorAll('.error-msg').forEach((element) => { element.textContent = ''; });
    }

    function validateField(fieldId) {
        const rule = rules[fieldId];
        const input = document.getElementById(fieldId);
        if (!rule || !input) return true;

        const isPassword = fieldId === 'password' || fieldId === 'confirm-password';
        const value = isPassword ? input.value : input.value.trim();

        if (rule.required && !value) {
            showError(fieldId, rule.messages.required);
            return false;
        }

        if (!value) {
            clearError(fieldId);
            return true;
        }

        if (rule.minLength && value.length < rule.minLength) {
            showError(fieldId, rule.messages.minLength);
            return false;
        }

        if (rule.pattern && !rule.pattern.test(value)) {
            showError(fieldId, rule.messages.pattern);
            return false;
        }

        if (rule.validate) {
            const result = rule.validate(value);
            if (result !== true) {
                showError(fieldId, typeof result === 'string' ? result : rule.messages.validate);
                return false;
            }
        }

        if (rule.matchField) {
            const otherField = document.getElementById(rule.matchField);
            if (otherField && value !== otherField.value) {
                showError(fieldId, rule.messages.matchField);
                return false;
            }
        }

        clearError(fieldId);
        return true;
    }

    function validateForm() {
        capFields.forEach((fieldId) => {
            const input = document.getElementById(fieldId);
            if (input) input.value = formatCase(fieldId, input.value).trim();
        });

        clearAllErrors();

        let firstInvalid = null;
        Object.keys(rules).forEach((fieldId) => {
            if (!validateField(fieldId) && !firstInvalid) {
                firstInvalid = document.getElementById(fieldId);
            }
        });

        if (firstInvalid) firstInvalid.focus();
        return !firstInvalid;
    }

    /* ==========================================
       5) LIVE VALIDATION & PASSWORD HELPERS
       ========================================== */
    Object.keys(rules).forEach((fieldId) => {
        const input = document.getElementById(fieldId);
        if (!input) return;

        input.addEventListener('blur', () => validateField(fieldId));
        input.addEventListener('input', () => {
            const group = input.closest('.form-group');
            if (group?.classList.contains('error')) validateField(fieldId);
        });

        if (input.tagName === 'SELECT') {
            input.addEventListener('change', () => validateField(fieldId));
        }
    });

    const passwordInput = document.getElementById('password');
    const confirmInput = document.getElementById('confirm-password');

    if (passwordInput && confirmInput) {
        passwordInput.addEventListener('input', () => {
            if (confirmInput.value) validateField('confirm-password');
        });
    }

    const meter = document.getElementById('pwMeter');
    const meterLabel = document.getElementById('pwStrength');
    const strengthLabels = ['', 'Weak', 'Fair', 'Good', 'Strong'];

    if (passwordInput && meter) {
        passwordInput.addEventListener('input', () => {
            const level = getStrengthLevel(passwordInput.value);
            meter.dataset.level = String(level);
            if (meterLabel) meterLabel.textContent = level ? strengthLabels[level] : '';
        });
    }

    const passwordChecks = {
        len: (password) => password.length >= 8,
        upper: (password) => /[A-Z]/.test(password),
        lower: (password) => /[a-z]/.test(password),
        number: (password) => /\d/.test(password),
        special: (password) => /[^A-Za-z0-9\s]/.test(password),
        nospace: (password) => !/\s/.test(password),
        norepeat: (password) => !/(.)\1\1/.test(password),
        common: (password) => !/password|qwerty|123456|abc123|letmein|admin/i.test(password)
    };

    function updateChecklist(password) {
        document.querySelectorAll('.pw-checklist li').forEach((item) => {
            const test = passwordChecks[item.dataset.rule];
            if (!test) return;
            item.classList.toggle('met', Boolean(password) && test(password));
            item.classList.toggle('unmet', Boolean(password) && !test(password));
        });
    }

    if (passwordInput) {
        passwordInput.addEventListener('input', () => updateChecklist(passwordInput.value));
    }

    const passwordHelp = document.getElementById('pwHelp');
    if (passwordInput && passwordHelp) {
        const openHelp = () => passwordHelp.classList.add('open');
        passwordInput.addEventListener('focus', openHelp);
        passwordInput.addEventListener('input', openHelp);
        passwordInput.addEventListener('blur', () => {
            if (!passwordInput.value) passwordHelp.classList.remove('open');
        });
    }

    document.querySelectorAll('.toggle-pw').forEach((button) => {
        const input = document.getElementById(button.dataset.target);
        if (!input) return;

        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', () => {
            const shouldShow = input.type === 'password';
            input.type = shouldShow ? 'text' : 'password';
            button.classList.toggle('is-visible', shouldShow);
            button.setAttribute('aria-label', shouldShow ? 'Hide password' : 'Show password');
            button.setAttribute('aria-pressed', String(shouldShow));
        });
    });

    /* ==========================================
       6) FORM SUBMIT — SUPABASE AUTH + OTP REDIRECT
       Guest / Registration ID metadata removed.
       ========================================== */
    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (!validateForm()) {
            const card = document.querySelector('.register-card');
            if (card) {
                card.classList.add('shake');
                window.setTimeout(() => card.classList.remove('shake'), 400);
            }
            return;
        }

        if (!window.supabaseClient?.auth) {
            alert('Registration service is unavailable. Please refresh the page and try again.');
            return;
        }

        const label = registerBtn?.querySelector('.btn-label');
        const spinner = registerBtn?.querySelector('.btn-spinner');

        if (registerBtn) registerBtn.disabled = true;
        if (label) label.hidden = true;
        if (spinner) spinner.hidden = false;

        try {
            const getValue = (id) => (form.querySelector(`#${id}`)?.value || '').trim();
            const getPassword = () => form.querySelector('#password')?.value || '';
            const email = getValue('email');
            const checkIn = toIsoDate(getValue('checkin'));

            if (!checkIn) {
                showError('checkin', 'Please enter a valid check-in date.');
                document.getElementById('checkin')?.focus();
                return;
            }

            // Create the user in Supabase Auth. No guest_id or reg_id is generated or submitted.
            const { error: authError } = await window.supabaseClient.auth.signUp({
                email,
                password: getPassword(),
                options: {
                    data: {
                        role: 'client',
                        full_name: getValue('fullname'),
                        phone: getValue('contact'),
                        institution: getValue('institution'),
                        branch: getValue('branch'),
                        gender: getValue('sex'),
                        unit: getValue('unit'),
                        address: getValue('address'),
                        check_in: checkIn
                    }
                }
            });

            if (authError) throw authError;

            // Preserve the existing OTP page handoff.
            sessionStorage.setItem('haven_otp_email', email);
            window.location.href = 'verify-otp.html';

        } catch (error) {
            console.error('[CMDI Registration] Registration error:', error);
            alert(error?.message || 'Could not register. Please try again.');

        } finally {
            if (registerBtn) registerBtn.disabled = false;
            if (label) label.hidden = false;
            if (spinner) spinner.hidden = true;
        }
    });

    /* ==========================================
       7) KEYBOARD SHORTCUTS
       ========================================== */
    form.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
            event.preventDefault();
            const inputs = [...form.querySelectorAll('input, select')];
            const index = inputs.indexOf(event.target);

            if (index > -1 && index < inputs.length - 1) {
                inputs[index + 1].focus();
            } else if (index === inputs.length - 1) {
                form.requestSubmit();
            }
        }

        if (event.key === 'Escape' && event.target.tagName === 'INPUT') {
            event.target.value = '';
            clearError(event.target.id);
            event.target.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });

    /* ==========================================
       8) SHAKE ANIMATION
       ========================================== */
    if (!document.getElementById('registerShakeCSS')) {
        const style = document.createElement('style');
        style.id = 'registerShakeCSS';
        style.textContent = `
            @keyframes haven-shake {
                0%, 100% { transform: translateX(0); }
                20% { transform: translateX(-6px); }
                40% { transform: translateX(6px); }
                60% { transform: translateX(-4px); }
                80% { transform: translateX(4px); }
            }
            .register-card.shake { animation: haven-shake 0.4s ease; }
        `;
        document.head.appendChild(style);
    }
});
