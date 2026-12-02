<<<<<<< HEAD
import { createClient } from 'npm:@supabase/supabase-js@^2';
import { corsHeaders as sdkCorsHeaders } from 'npm:@supabase/supabase-js@^2/cors';

/* ---------- settings ---------- */
const TOKEN_TTL_HOURS = 48;
const OTP_COOLDOWN_SECONDS = 60;
const MAX_OTP_SENDS = 5;
const MAX_VERIFY_ATTEMPTS = 5;
const RELINK_MIN_MINUTES = 5;

const LOGIN_OTP_TTL_MINUTES = 10;
const LOGIN_OTP_COOLDOWN_SECONDS = 60;
const LOGIN_OTP_MAX_SENDS = 4;       // initial send + up to three resends
const LOGIN_OTP_MAX_ATTEMPTS = 5;

// Use Supabase SDK's maintained CORS allow-list so browser preflight
// requests include every header sent by current supabase-js versions.
// Add the custom header used by Google Apps Script intake.
const cors = {
    ...sdkCorsHeaders,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': `${sdkCorsHeaders['Access-Control-Allow-Headers']}, x-intake-secret, x-supabase-api-version, x-region`,
};

/* ---------- shared helpers ---------- */
function reply(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
    });
}

function fail(code: string, extra: Record<string, unknown> = {}): Response {
    return reply({ ok: false, code, ...extra });
}

class HttpError extends Error {
    status: number;
    constructor(message: string, status = 400) {
        super(message);
        this.status = status;
    }
}

async function sha256Hex(value: string): Promise<string> {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
}

function newToken(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

function newReference(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return 'CMDI-' + Array.from(bytes)
        .map((byte) => alphabet[byte % alphabet.length])
        .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

function maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!domain) return '***';
    const visible = local.length <= 3 ? local.slice(0, 1) : local.slice(0, 3);
    return `${visible}***@${domain}`;
}

function text(value: unknown, max: number): string {
    return String(value ?? '').trim().slice(0, max);
}

function getDefaultKey(legacyName: string, collectionName: string): string {
    const legacy = Deno.env.get(legacyName);
    if (legacy) return legacy;

    const raw = Deno.env.get(collectionName);
    if (!raw) return '';

    try {
        const parsed = JSON.parse(raw);
        return typeof parsed?.default === 'string' ? parsed.default : '';
    } catch {
        return '';
    }
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
    const parts = jwt.split('.');
    if (parts.length !== 3) throw new HttpError('Invalid session token.', 500);

    const encoded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = encoded + '='.repeat((4 - encoded.length % 4) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ---------- registration link helper (outside request handler) ---------- */
async function issueLink(registrationId: string): Promise<{ link: string; expires_at: string }> {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = getDefaultKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');
    const siteUrl = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');
    if (!supabaseUrl || !serviceKey || !siteUrl) throw new HttpError('Registration link configuration is missing.', 500);

    const admin = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    const token = newToken();
    const expiresAt = new Date(Date.now() + TOKEN_TTL_HOURS * 3600 * 1000).toISOString();

    const { error: expireError } = await admin.from('registration_tokens')
        .update({ expires_at: new Date().toISOString() })
        .eq('registration_id', registrationId)
        .is('used_at', null);
    if (expireError) throw new HttpError('Could not expire older registration links.', 500);

    const { error: insertError } = await admin.from('registration_tokens').insert({
        registration_id: registrationId,
        token_hash: await sha256Hex(token),
        expires_at: expiresAt,
    });
    if (insertError) throw new HttpError('Could not create the registration link.', 500);

    return { link: `${siteUrl}/verify-otp.html?token=${encodeURIComponent(token)}`, expires_at: expiresAt };
}



/* ---------- CMDI group invitation email helper ---------- */
type GroupInvitationForEmail = {
    email: string;
    invitation_token: string;
};

async function sendGroupInvitationEmails(args: {
    group_booking_id: string;
    room_number: string;
    group_size: number;
    hold_expires_at: string;
    invitations: GroupInvitationForEmail[];
}): Promise<{ sent_count: number }> {
    const webhookUrl = Deno.env.get('GROUP_INVITE_WEBHOOK_URL') || '';
    const webhookSecret = Deno.env.get('GROUP_INVITE_WEBHOOK_SECRET') || '';
    const siteUrl = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');

    if (!webhookUrl || !webhookSecret || !siteUrl) {
        throw new Error('Group invitation email configuration is missing.');
    }

    if (!args.invitations.length) {
        throw new Error('There are no invitations to send.');
    }

    const invitations = args.invitations.map((invite) => ({
        to: invite.email,
        link: `${siteUrl}/group-invitation.html?token=${encodeURIComponent(invite.invitation_token)}`,
    }));

    const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'follow',
        body: JSON.stringify({
            action: 'send_group_invitations',
            secret: webhookSecret,
            hotel_name: 'CMDI Hotel',
            group_booking_id: args.group_booking_id,
            room_number: args.room_number,
            group_size: args.group_size,
            hold_expires_at: args.hold_expires_at,
            invitations,
        }),
    });

    const result = await response.json().catch(() => null) as Record<string, unknown> | null;

    if (!response.ok || !result || result.ok !== true || Number(result.sent_count) !== invitations.length) {
        throw new Error('Google Apps Script could not send every group invitation email.');
    }

    return { sent_count: invitations.length };
}

/* ---------- request handler ---------- */
Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return reply({ ok: false, error: 'Method not allowed.' }, 405);

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
        const serviceKey = getDefaultKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');
        const anonKey = getDefaultKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS');
        const siteUrl = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');
        const intakeSecret = Deno.env.get('INTAKE_SECRET') || '';

        if (!supabaseUrl || !serviceKey || !anonKey) {
            throw new HttpError('Supabase environment keys are missing.', 500);
        }

        const admin = createClient(supabaseUrl, serviceKey, {
            auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });

        // Fresh public client per operation. No user session is persisted in the Edge Function.
        const anon = () => createClient(supabaseUrl, anonKey, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
                detectSessionInUrl: false,
                flowType: 'implicit',
            },
        });

        // Store the session_id from the exact Auth session that passed OTP.
        // RLS checks this row before allowing protected browser queries.
        async function recordVerifiedSession(accessToken: string, userId: string): Promise<void> {
            const claims = decodeJwtPayload(accessToken);
            const sessionId = String(claims.session_id || '');
            const subject = String(claims.sub || '');

            if (!sessionId || subject !== userId) {
                throw new HttpError('Could not identify the verified login session.', 500);
            }

            const { error } = await admin.from('login_otp_sessions').upsert({
                session_id: sessionId,
                user_id: userId,
                verified_at: new Date().toISOString(),
            }, { onConflict: 'session_id' });

            if (error) {
                console.error('recordVerifiedSession failed:', error.message);
                throw new HttpError('Could not save the verified login session.', 500);
            }
        }

        // Verify that a registration link is valid and still belongs to a pending registration.
        async function checkToken(rawToken: unknown): Promise<
            | { ok: true; tok: any; reg: any }
            | { ok: false; code: string }
        > {
            const token = String(rawToken || '');
            if (token.length < 20 || token.length > 200) return { ok: false, code: 'invalid' };

            const { data: tok, error: tokenError } = await admin
                .from('registration_tokens')
                .select('*')
                .eq('token_hash', await sha256Hex(token))
                .maybeSingle();

            if (tokenError) throw new HttpError('Could not check the registration link.', 500);
            if (!tok) return { ok: false, code: 'invalid' };
            if (tok.used_at) return { ok: false, code: 'used' };
            if (new Date(tok.expires_at).getTime() < Date.now()) return { ok: false, code: 'expired' };
            if (Number(tok.failed_attempts || 0) >= MAX_VERIFY_ATTEMPTS) return { ok: false, code: 'locked' };

            const { data: reg, error: regError } = await admin
                .from('client_registrations')
                .select('*')
                .eq('id', tok.registration_id)
                .maybeSingle();

            if (regError) throw new HttpError('Could not load the registration.', 500);
            if (!reg || reg.status === 'cancelled') return { ok: false, code: 'invalid' };
            if (reg.status === 'verified') return { ok: false, code: 'used' };

            return { ok: true, tok, reg };
        }

        const body = await req.json().catch(() => ({} as Record<string, unknown>));
        const action = String((body as any).action || '');


        /* =============== GROUP BOOKING ACTIONS =============== */
        const groupActions = new Set([
            'create_group_booking',
            'get_group_invitation',
            'accept_group_invitation',
            'decline_group_invitation',
            'add_group_invitation',
            'get_group_booking',
            'confirm_group_booking',
            'cancel_group_booking',
            'complete_group_booking',
        ]);

        if (groupActions.has(action)) {
            // Forward the real logged-in user's JWT to PostgREST.
            // This is required for auth.uid() and is_login_otp_verified().
            const authorization = req.headers.get('Authorization') || '';
            const bearerMatch = /^Bearer\s+(.+)$/i.exec(authorization);
            if (!bearerMatch) throw new HttpError('A signed-in CMDI session is required.', 401);

            const accessToken = bearerMatch[1].trim();
            if (!accessToken) throw new HttpError('Invalid authentication token.', 401);

            const userClient = createClient(supabaseUrl, anonKey, {
                global: {
                    headers: { Authorization: `Bearer ${accessToken}` },
                },
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                    detectSessionInUrl: false,
                },
            });

            // Verify the access token with Supabase Auth before invoking privileged RPCs.
            const { data: authenticatedUser, error: authenticatedUserError } =
                await userClient.auth.getUser(accessToken);

            if (authenticatedUserError || !authenticatedUser?.user) {
                throw new HttpError('Your CMDI login session is invalid or expired.', 401);
            }

            let rpcArgs: Record<string, unknown>;

            switch (action) {
                case 'create_group_booking': {
                    const roomNumber = text((body as any).room_number, 30);
                    const rawEmails = (body as any).invitee_emails;
                    if (!roomNumber) throw new HttpError('A room number is required.');
                    if (!Array.isArray(rawEmails)) throw new HttpError('Invitee emails must be an array.');
                    const inviteeEmails = rawEmails.map((value: unknown) => text(value, 254).toLowerCase());
                    if (inviteeEmails.length < 1 || inviteeEmails.some((email: string) => !EMAIL_RE.test(email))) {
                        throw new HttpError('Provide at least one valid CMDI member email address.');
                    }
                    rpcArgs = {
                        p_room_number: roomNumber,
                        p_invitee_emails: inviteeEmails,
                    };
                    break;
                }

                case 'get_group_invitation':
                case 'accept_group_invitation':
                case 'decline_group_invitation': {
                    const token = String((body as any).token || '');
                    if (token.length < 20 || token.length > 200) throw new HttpError('Invalid invitation token.');
                    rpcArgs = { p_token: token };
                    break;
                }

                case 'add_group_invitation': {
                    const groupBookingId = text((body as any).group_booking_id, 64);
                    const inviteeEmail = text((body as any).invitee_email, 254).toLowerCase();
                    if (!groupBookingId || !EMAIL_RE.test(inviteeEmail)) {
                        throw new HttpError('A valid group booking ID and invitee email are required.');
                    }
                    rpcArgs = {
                        p_group_booking_id: groupBookingId,
                        p_invitee_email: inviteeEmail,
                    };
                    break;
                }

                case 'get_group_booking':
                case 'confirm_group_booking':
                case 'cancel_group_booking':
                case 'complete_group_booking': {
                    const groupBookingId = text((body as any).group_booking_id, 64);
                    if (!groupBookingId) throw new HttpError('A group booking ID is required.');
                    rpcArgs = { p_group_booking_id: groupBookingId };
                    break;
                }

                default:
                    throw new HttpError('Unsupported group booking action.', 400);
            }

            const { data: rpcData, error: rpcError } = await userClient.rpc(action, rpcArgs);
            if (rpcError) {
                console.error(`Group RPC ${action} failed:`, rpcError.message);
                throw new HttpError(rpcError.message || 'Group booking request failed.', 400);
            }

            // Create the group and send each invitation through the existing Google Apps Script MailApp.
            if (action === 'create_group_booking') {
                const invitations = Array.isArray((rpcData as any)?.invitations)
                    ? (rpcData as any).invitations as GroupInvitationForEmail[]
                    : [];

                try {
                    const mailResult = await sendGroupInvitationEmails({
                        group_booking_id: String((rpcData as any).group_booking_id),
                        room_number: String((rpcData as any).room_number),
                        group_size: Number((rpcData as any).group_size),
                        hold_expires_at: String((rpcData as any).hold_expires_at),
                        invitations,
                    });

                    // Do not return raw invitation tokens to the browser after successful email delivery.
                    const safeInvitations = invitations.map((invite) => ({
                        email: invite.email,
                        status: 'sent',
                    }));

                    return reply({
                        ...(rpcData as Record<string, unknown>),
                        invitations: safeInvitations,
                        invitations_sent: mailResult.sent_count,
                    });
                } catch (mailError) {
                    // Keep the 30-minute hold active so the leader can retry or share secure links.
                    // The invitation tokens are account-bound in the database; only the leader receives
                    // these fallback links in this authenticated response.
                    const siteUrl = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');
                    const fallbackInvitations = invitations.map((invite) => ({
                        email: invite.email,
                        status: 'email_failed',
                        invitation_link: `${siteUrl}/group-invitation.html?token=${encodeURIComponent(invite.invitation_token)}`,
                    }));

                    console.error('Group invitation email delivery failed:', mailError);

                    return reply({
                        ok: true,
                        code: 'group_created_email_failed',
                        group_booking_id: (rpcData as any).group_booking_id,
                        room_number: (rpcData as any).room_number,
                        group_size: (rpcData as any).group_size,
                        hold_expires_at: (rpcData as any).hold_expires_at,
                        invitations: fallbackInvitations,
                        warning: 'The group was created, but email delivery failed. The leader can share the returned invitation links manually.',
                    }, 200);
                }
            }

            // Send a replacement invitation through MailApp.
            if (action === 'add_group_invitation') {
                const groupBookingId = String((rpcData as any).group_booking_id);
                let groupInfo: any = {};
                const { data: groupData, error: groupError } = await userClient.rpc(
                    'get_group_booking',
                    { p_group_booking_id: groupBookingId },
                );
                if (!groupError && groupData) groupInfo = groupData;

                try {
                    await sendGroupInvitationEmails({
                        group_booking_id: groupBookingId,
                        room_number: String(groupInfo.room_number || ''),
                        group_size: Number(groupInfo.group_size || 0),
                        hold_expires_at: String((rpcData as any).expires_at || groupInfo.hold_expires_at || ''),
                        invitations: [{
                            email: String((rpcData as any).email),
                            invitation_token: String((rpcData as any).invitation_token),
                        }],
                    });

                    return reply({
                        ok: true,
                        code: 'invitation_sent',
                        group_booking_id: groupBookingId,
                        email: (rpcData as any).email,
                    });
                } catch (mailError) {
                    const siteUrl = (Deno.env.get('SITE_URL') || '').replace(/\/+$/, '');
                    console.error('Replacement invitation email delivery failed:', mailError);

                    return reply({
                        ok: true,
                        code: 'invitation_email_failed',
                        group_booking_id: groupBookingId,
                        email: (rpcData as any).email,
                        invitation_link: `${siteUrl}/group-invitation.html?token=${encodeURIComponent(String((rpcData as any).invitation_token))}`,
                        warning: 'Email delivery failed. Share this invitation link manually with the invited CMDI member.',
                    }, 200);
                }
            }

            return reply(rpcData);
        }

        /* =============== INTAKE: GOOGLE APPS SCRIPT =============== */
        if (action === 'intake') {
            const suppliedSecret = req.headers.get('x-intake-secret') || '';
            if (!intakeSecret || !timingSafeEqual(suppliedSecret, intakeSecret)) {
                throw new HttpError('Unauthorized.', 401);
            }
            if (!siteUrl) throw new HttpError('SITE_URL is not configured.', 500);

            const responseId = text((body as any).response_id, 200);
            const fullName = text((body as any).full_name, 120);
            const email = text((body as any).email, 254).toLowerCase();
            const phone = text((body as any).phone, 30);

            if (!responseId) throw new HttpError('Missing response_id.');
            if (fullName.length < 2) throw new HttpError('Full name is required.');
            if (!EMAIL_RE.test(email)) throw new HttpError('A valid email address is required.');
            if (!/^[0-9+\-()\s]{7,30}$/.test(phone)) throw new HttpError('A valid contact number is required.');

            const rawDetails = (body as any).details && typeof (body as any).details === 'object'
                ? (body as any).details
                : {};
            const details: Record<string, string> = {};
            for (const key of ['institution', 'branch', 'unit', 'address', 'sex', 'check_in']) {
                if (rawDetails[key] != null && String(rawDetails[key]).trim() !== '') {
                    details[key] = text(rawDetails[key], 300);
                }
            }

            const { data: bySame, error: sameError } = await admin
                .from('client_registrations')
                .select('id, status, reference')
                .eq('form_response_id', responseId)
                .maybeSingle();
            if (sameError) throw new HttpError('Could not check the submitted response.', 500);

            const { data: byEmail, error: emailError } = await admin
                .from('client_registrations')
                .select('id, status, reference')
                .eq('email', email)
                .in('status', ['pending', 'verified'])
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (emailError) throw new HttpError('Could not check the existing registration.', 500);

            const existing = bySame || byEmail;
            if (existing) {
                if (existing.status === 'verified') {
                    return reply({ ok: true, status: 'duplicate_verified', reference: existing.reference });
                }

                // A retry of the same Google Form response can get a fresh link immediately.
                // A second response for the same email is throttled for a few minutes.
                if (!bySame) {
                    const { data: last, error: lastError } = await admin
                        .from('registration_tokens')
                        .select('created_at')
                        .eq('registration_id', existing.id)
                        .order('created_at', { ascending: false })
                        .limit(1)
                        .maybeSingle();
                    if (lastError) throw new HttpError('Could not check the previous registration link.', 500);

                    if (last && Date.now() - new Date(last.created_at).getTime() < RELINK_MIN_MINUTES * 60000) {
                        return reply({ ok: true, status: 'duplicate_recent', reference: existing.reference });
                    }
                }

                const { link, expires_at } = await issueLink(existing.id);
                return reply({ ok: true, status: 'duplicate_resent', reference: existing.reference, link, expires_at });
            }

            const { data: created, error: insertError } = await admin
                .from('client_registrations')
                .insert({
                    reference: newReference(),
                    form_response_id: responseId,
                    email,
                    full_name: fullName,
                    phone,
                    details,
                })
                .select('id, reference')
                .single();

            if (insertError) {
                if (insertError.code === '23505') return reply({ ok: true, status: 'duplicate_recent' });
                console.error('client_registrations insert failed:', insertError.message);
                throw new HttpError('Could not save the registration.', 500);
            }

            const { link, expires_at } = await issueLink(created.id);
            return reply({ ok: true, status: 'created', reference: created.reference, link, expires_at });
        }

        /* =============== START LOGIN: PASSWORD THEN OTP =============== */
        if (action === 'start_login') {
            const email = text((body as any).email, 254).toLowerCase();
            const password = String((body as any).password || '');
            if (!EMAIL_RE.test(email) || !password || password.length > 1024) return fail('invalid_credentials');

            // Validate password using Auth, but NEVER return this temporary password-auth session.
            const passwordClient = anon();
            const { data: passwordData, error: passwordError } = await passwordClient.auth.signInWithPassword({
                email,
                password,
            });

            if (passwordError || !passwordData?.user) {
                const message = String(passwordError?.message || '').toLowerCase();
                if (message.includes('not confirmed')) return fail('email_not_confirmed');
                if (passwordError?.status === 429 || message.includes('rate') || message.includes('too many')) {
                    return fail('email_rate_limited');
                }
                return fail('invalid_credentials');
            }

            const userId = passwordData.user.id;
            const registeredEmail = String(passwordData.user.email || email).trim().toLowerCase();
            if (!EMAIL_RE.test(registeredEmail)) return fail('invalid_credentials');

            // Revoke only the temporary session created for this password check.
            // This does not sign the account out from other browsers/devices.
            await passwordClient.auth.signOut({ scope: 'local' }).catch(() => ({ error: null }));

            // Invalidate older unconsumed challenges for this user. Only the newest challenge remains usable.
            const now = new Date().toISOString();
            const { error: invalidateError } = await admin
                .from('login_otp_challenges')
                .update({ consumed_at: now })
                .eq('user_id', userId)
                .is('consumed_at', null);
            if (invalidateError) throw new HttpError('Could not prepare the login verification.', 500);

            const challengeId = newToken();
            const challengeHash = await sha256Hex(challengeId);
            const expiresAt = new Date(Date.now() + LOGIN_OTP_TTL_MINUTES * 60000).toISOString();

            const { error: challengeError } = await admin.from('login_otp_challenges').insert({
                challenge_hash: challengeHash,
                user_id: userId,
                email: registeredEmail,
                expires_at: expiresAt,
                send_count: 0,
                failed_attempts: 0,
            });
            if (challengeError) {
                console.error('login_otp_challenges insert failed:', challengeError.message);
                throw new HttpError('Could not create the login verification challenge.', 500);
            }

            // Existing accounts only. This must not create a new account during login.
            const { error: sendError } = await anon().auth.signInWithOtp({
                email: registeredEmail,
                options: { shouldCreateUser: false },
            });

            if (sendError) {
                await admin.from('login_otp_challenges').delete().eq('challenge_hash', challengeHash);
                const message = String(sendError.message || '').toLowerCase();
                if (sendError.status === 429 || message.includes('rate') || message.includes('seconds') || message.includes('too many')) {
                    return fail('email_rate_limited');
                }
                if (message.includes('not confirmed')) return fail('email_not_confirmed');
                console.error('login signInWithOtp failed:', sendError.message);
                return fail('send_failed');
            }

            const { error: sentUpdateError } = await admin.from('login_otp_challenges').update({
                send_count: 1,
                last_sent_at: new Date().toISOString(),
            }).eq('challenge_hash', challengeHash);
            if (sentUpdateError) throw new HttpError('OTP was sent, but the challenge could not be updated.', 500);

            return reply({
                ok: true,
                challenge_id: challengeId,
                masked_email: maskEmail(registeredEmail),
                retry_after: LOGIN_OTP_COOLDOWN_SECONDS,
            });
        }

        /* =============== RESEND LOGIN OTP =============== */
        if (action === 'resend_login_otp') {
            const challengeId = String((body as any).challenge_id || '');
            if (challengeId.length < 20 || challengeId.length > 200) return fail('invalid_challenge');

            const challengeHash = await sha256Hex(challengeId);
            const { data: challenge, error: challengeError } = await admin
                .from('login_otp_challenges')
                .select('*')
                .eq('challenge_hash', challengeHash)
                .maybeSingle();
            if (challengeError) throw new HttpError('Could not load the login challenge.', 500);
            if (!challenge || challenge.consumed_at) return fail('invalid_challenge');
            if (new Date(challenge.expires_at).getTime() < Date.now()) return fail('challenge_expired');
            if (Number(challenge.failed_attempts || 0) >= LOGIN_OTP_MAX_ATTEMPTS) return fail('locked');
            if (Number(challenge.send_count || 0) >= LOGIN_OTP_MAX_SENDS) return fail('too_many_sends');

            if (challenge.last_sent_at) {
                const elapsed = Math.floor((Date.now() - new Date(challenge.last_sent_at).getTime()) / 1000);
                if (elapsed < LOGIN_OTP_COOLDOWN_SECONDS) {
                    return fail('cooldown', { retry_after: LOGIN_OTP_COOLDOWN_SECONDS - elapsed });
                }
            }

            const { error: sendError } = await anon().auth.signInWithOtp({
                email: challenge.email,
                options: { shouldCreateUser: false },
            });
            if (sendError) {
                const message = String(sendError.message || '').toLowerCase();
                if (sendError.status === 429 || message.includes('rate') || message.includes('seconds') || message.includes('too many')) {
                    return fail('email_rate_limited');
                }
                console.error('resend login OTP failed:', sendError.message);
                return fail('send_failed');
            }

            const { error: updateError } = await admin.from('login_otp_challenges').update({
                send_count: Number(challenge.send_count || 0) + 1,
                last_sent_at: new Date().toISOString(),
            }).eq('id', challenge.id);
            if (updateError) throw new HttpError('OTP was sent, but the challenge could not be updated.', 500);

            return reply({ ok: true, retry_after: LOGIN_OTP_COOLDOWN_SECONDS });
        }

        /* =============== VERIFY LOGIN OTP =============== */
        if (action === 'verify_login_otp') {
            const challengeId = String((body as any).challenge_id || '');
            const code = String((body as any).code || '').trim();
            if (!/^\d{6}$/.test(code)) return fail('bad_code_format');
            if (challengeId.length < 20 || challengeId.length > 200) return fail('invalid_challenge');

            const challengeHash = await sha256Hex(challengeId);
            const { data: challenge, error: challengeError } = await admin
                .from('login_otp_challenges')
                .select('*')
                .eq('challenge_hash', challengeHash)
                .maybeSingle();
            if (challengeError) throw new HttpError('Could not load the login challenge.', 500);
            if (!challenge || challenge.consumed_at) return fail('invalid_challenge');
            if (new Date(challenge.expires_at).getTime() < Date.now()) return fail('challenge_expired');
            if (Number(challenge.failed_attempts || 0) >= LOGIN_OTP_MAX_ATTEMPTS) return fail('locked');

            const { data: verified, error: verifyError } = await anon().auth.verifyOtp({
                email: challenge.email,
                token: code,
                type: 'email',
            });

            if (verifyError || !verified?.session || !verified?.user || verified.user.id !== challenge.user_id) {
                const attempts = Number(challenge.failed_attempts || 0) + 1;
                const { error: attemptsError } = await admin.from('login_otp_challenges')
                    .update({ failed_attempts: attempts })
                    .eq('id', challenge.id)
                    .is('consumed_at', null);
                if (attemptsError) throw new HttpError('Could not record the unsuccessful OTP attempt.', 500);
                if (attempts >= LOGIN_OTP_MAX_ATTEMPTS) return fail('locked');
                return fail('otp_invalid', { attempts_left: LOGIN_OTP_MAX_ATTEMPTS - attempts });
            }

            if (String(verified.user.email || '').toLowerCase() !== String(challenge.email).toLowerCase()) {
                return fail('invalid_challenge');
            }

            // Consume the challenge once, before authorizing the exact newly-created session.
            const { data: consumed, error: consumeError } = await admin.from('login_otp_challenges')
                .update({ consumed_at: new Date().toISOString() })
                .eq('id', challenge.id)
                .is('consumed_at', null)
                .select('id');
            if (consumeError || !consumed || consumed.length === 0) return fail('invalid_challenge');

            await recordVerifiedSession(verified.session.access_token, verified.user.id);

            return reply({
                ok: true,
                access_token: verified.session.access_token,
                refresh_token: verified.session.refresh_token,
            });
        }

        /* =============== LOOKUP: REGISTRATION LINK =============== */
        if (action === 'lookup') {
            const result = await checkToken((body as any).token);
            if (!result.ok) return fail(result.code);
            const { tok, reg } = result;

            const wait = tok.otp_last_sent_at
                ? Math.max(0, OTP_COOLDOWN_SECONDS - Math.floor((Date.now() - new Date(tok.otp_last_sent_at).getTime()) / 1000))
                : 0;

            return reply({
                ok: true,
                masked_email: maskEmail(reg.email),
                first_name: String(reg.full_name || '').split(' ')[0],
                code_sent: Number(tok.otp_send_count || 0) > 0,
                retry_after: wait,
            });
        }

        /* =============== SEND REGISTRATION OTP =============== */
        if (action === 'send_otp') {
            const result = await checkToken((body as any).token);
            if (!result.ok) return fail(result.code);
            const { tok, reg } = result;

            if (tok.otp_last_sent_at) {
                const elapsed = Math.floor((Date.now() - new Date(tok.otp_last_sent_at).getTime()) / 1000);
                if (elapsed < OTP_COOLDOWN_SECONDS) return fail('cooldown', { retry_after: OTP_COOLDOWN_SECONDS - elapsed });
            }
            if (Number(tok.otp_send_count || 0) >= MAX_OTP_SENDS) return fail('too_many_sends');

            const { error: sendError } = await anon().auth.signInWithOtp({
                email: reg.email,
                options: { shouldCreateUser: true },
            });
            if (sendError) {
                const message = String(sendError.message || '').toLowerCase();
                if (sendError.status === 429 || message.includes('rate') || message.includes('seconds') || message.includes('too many')) {
                    return fail('email_rate_limited');
                }
                if (message.includes('invitation only')) return fail('invite_only_blocked');
                console.error('registration signInWithOtp failed:', sendError.message);
                return fail('send_failed');
            }

            const { error: updateError } = await admin.from('registration_tokens').update({
                otp_last_sent_at: new Date().toISOString(),
                otp_send_count: Number(tok.otp_send_count || 0) + 1,
            }).eq('id', tok.id);
            if (updateError) throw new HttpError('OTP was sent, but the registration token could not be updated.', 500);

            return reply({ ok: true, retry_after: OTP_COOLDOWN_SECONDS });
        }

        /* =============== VERIFY REGISTRATION OTP =============== */
        if (action === 'verify_otp') {
            const code = String((body as any).code || '').trim();
            if (!/^\d{6}$/.test(code)) return fail('bad_code_format');

            const result = await checkToken((body as any).token);
            if (!result.ok) return fail(result.code);
            const { tok, reg } = result;

            const { data: verified, error: verifyError } = await anon().auth.verifyOtp({
                email: reg.email,
                token: code,
                type: 'email',
            });

            if (verifyError || !verified?.session || !verified?.user) {
                const attempts = Number(tok.failed_attempts || 0) + 1;
                const { error: attemptsError } = await admin.from('registration_tokens')
                    .update({ failed_attempts: attempts })
                    .eq('id', tok.id)
                    .is('used_at', null);
                if (attemptsError) throw new HttpError('Could not record the unsuccessful OTP attempt.', 500);
                if (attempts >= MAX_VERIFY_ATTEMPTS) return fail('locked');
                return fail('otp_invalid', { attempts_left: MAX_VERIFY_ATTEMPTS - attempts });
            }

            if (String(verified.user.email || '').toLowerCase() !== String(reg.email).toLowerCase()) {
                return fail('invalid');
            }

            /* --- Create or complete the client profile --- */
            const details = (reg.details || {}) as Record<string, string>;
            const sexRaw = String(details.sex || '').trim().toLowerCase();
            const gender = ['male', 'm', 'man'].includes(sexRaw)
                ? 'Male'
                : ['female', 'f', 'woman'].includes(sexRaw)
                    ? 'Female'
                    : null;

            const wanted: Record<string, unknown> = {
                full_name: reg.full_name,
                phone: reg.phone,
                institution: details.institution || null,
                branch: details.branch || null,
                unit: details.unit || null,
                address: details.address || null,
                gender,
                check_in: /^\d{4}-\d{2}-\d{2}$/.test(details.check_in || '') ? details.check_in : null,
};

            const { data: current, error: currentError } = await admin.from('profiles')
                .select('*')
                .eq('id', verified.user.id)
                .maybeSingle();
            if (currentError) throw new HttpError('Could not load the client profile.', 500);

            // Do not silently assign a Guest ID to a pre-existing incomplete
            // account (for example, the unresolved Clark CMDI-email profile).
            // Reconcile such accounts separately before allowing registration.
            if (current && String(current.role || '').toLowerCase() !== 'client') {
                console.error('Registration email belongs to a non-Client profile:', {
                    profile_id: current.id,
                    role: current.role,
                });
                return fail('profile_role_conflict');
            }
            if (current && !String(current.guest_id || '').trim()) {
                console.error('Pre-existing Client profile has no Guest ID; manual reconciliation required:', {
                    profile_id: current.id,
                });
                return fail('profile_guest_id_missing');
            }

            const profile: Record<string, unknown> = { id: verified.user.id };
            for (const [key, value] of Object.entries(wanted)) {
                // Preserve any non-empty data already maintained by staff/admin.
                if (value !== null && value !== '' && (!current || current[key] == null || current[key] === '')) {
                    profile[key] = value;
                }
            }
            profile.registration_id = reg.id;

            const { data: savedProfile, error: profileError } = await admin.from('profiles')
                .upsert(profile, { onConflict: 'id' })
                .select('id, role, guest_id, registration_id')
                .single();
            if (profileError || !savedProfile) {
                console.error('profile upsert failed:', profileError?.message || 'No profile returned.');
                return fail('profile_failed');
            }

            // New profiles receive their Guest ID from the database BEFORE INSERT
            // trigger. Existing profiles must already have a valid Guest ID.
            if (
                String(savedProfile.role || '').toLowerCase() !== 'client' ||
                !String(savedProfile.guest_id || '').trim()
            ) {
                console.error('Registration profile has no valid Client Guest ID:', {
                    profile_id: savedProfile.id,
                    role: savedProfile.role,
                    has_guest_id: !!savedProfile.guest_id,
                });
                return fail('guest_id_missing');
            }

            const { error: profileStatusError } = await admin.from('profiles')
                .update({ registration_status: 'verified' })
                .eq('id', verified.user.id);
            if (profileStatusError) {
                throw new HttpError('Guest ID was confirmed, but registration status could not be updated.', 500);
            }

            // Record this exact OTP-verified session so the RLS OTP gate allows it.
            await recordVerifiedSession(verified.session.access_token, verified.user.id);

            // Claim this link once. If another request already claimed it, do not return a session.
            const { data: claimed, error: claimError } = await admin.from('registration_tokens')
                .update({ used_at: new Date().toISOString() })
                .eq('id', tok.id)
                .is('used_at', null)
                .select('id');
            if (claimError || !claimed || claimed.length === 0) return fail('used');

            const { error: registrationUpdateError } = await admin.from('client_registrations').update({
                status: 'verified',
                user_id: verified.user.id,
                verified_at: new Date().toISOString(),
            }).eq('id', reg.id);
            if (registrationUpdateError) throw new HttpError('Your code was verified, but registration status could not be updated.', 500);

            return reply({
                ok: true,
                access_token: verified.session.access_token,
                refresh_token: verified.session.refresh_token,
            });
        }

        throw new HttpError('Unknown action.', 400);
    } catch (error) {
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof Error ? error.message : 'Something went wrong.';
        if (!(error instanceof HttpError)) console.error('registration function error:', error);
        return reply({ ok: false, error: message }, status);
    }
});
=======
// CMDI secure staff invitation endpoint.
// Deploy with Supabase CLI. SUPABASE_SERVICE_ROLE_KEY stays server-side only.
import { createClient } from 'npm:@supabase/supabase-js@2';

<<<<<<< HEAD
function getDefaultKey(dictionaryName: string, legacyName: string): string | null {
  const raw = Deno.env.get(dictionaryName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const value = parsed.default;
      if (typeof value === 'string' && value.length > 0) return value;
    } catch (error) {
      console.error(`[CMDI staff-provision] Could not parse ${dictionaryName}:`, error);
    }
  }
  return Deno.env.get(legacyName) || null;
}

const allowedOrigins = (Deno.env.get('CMDI_ALLOWED_ORIGINS')
  ?? 'https://newcheckin-rose.vercel.app')
=======
const allowedOrigins = (Deno.env.get('CMDI_ALLOWED_ORIGINS')
  ?? 'https://cmdi-hotel-check-in.vercel.app')
>>>>>>> 4b37ebf4172cb3faf9aeee4c3fb66af9e7f38305
  .split(',').map((value) => value.trim()).filter(Boolean);

function corsFor(origin: string | null): Record<string, string> | null {
  if (!origin || !allowedOrigins.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(status: number, body: Record<string, unknown>, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const corsHeaders = corsFor(req.headers.get('Origin'));
  if (!corsHeaders) return new Response('Origin not allowed.', { status: 403 });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed.' }, corsHeaders);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
<<<<<<< HEAD
  // Current Supabase projects expose key dictionaries; retain legacy fallbacks.
  const anonKey = getDefaultKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const serviceRoleKey = getDefaultKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
=======
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
>>>>>>> 4b37ebf4172cb3faf9aeee4c3fb66af9e7f38305
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: 'Staff provisioning is not configured on the server.' }, corsHeaders);
  }

  const authorization = req.headers.get('Authorization') ?? '';
  const token = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!token) return json(401, { error: 'Authentication required.' }, corsHeaders);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data: userResult, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userResult.user) return json(401, { error: 'Invalid or expired session.' }, corsHeaders);
    const actor = userResult.user;

    const { data: actorProfile, error: profileError } = await adminClient
      .from('profiles')
      .select('id,full_name,role,status,access_expires_at')
      .eq('id', actor.id)
      .single();
    if (profileError || !actorProfile || actorProfile.role !== 'manager' || actorProfile.status !== 'active') {
      return json(403, { error: 'Only an active Manager can invite staff.' }, corsHeaders);
    }
    if (actorProfile.access_expires_at && new Date(actorProfile.access_expires_at).getTime() < Date.now()) {
      return json(403, { error: 'Manager access has expired.' }, corsHeaders);
    }

    // Verify the user's OTP session in the user-context client, not as service role.
    const { data: otpVerified, error: otpError } = await userClient.rpc('is_login_otp_verified');
    if (otpError || otpVerified !== true) return json(403, { error: 'A verified Login OTP session is required.' }, corsHeaders);
    const { data: profileUsable, error: usableError } = await userClient.rpc('profile_is_usable');
    if (usableError || profileUsable !== true) return json(403, { error: 'The Manager profile is not usable.' }, corsHeaders);

    let payload: { full_name?: string; email?: string; role?: string };
    try { payload = await req.json(); }
    catch { return json(400, { error: 'Invalid JSON body.' }, corsHeaders); }

    const fullName = String(payload.full_name ?? '').trim();
    const email = String(payload.email ?? '').trim().toLowerCase();
    const role = String(payload.role ?? '').trim().toLowerCase();
    const allowedRoles = new Set(['manager', 'front-desk', 'housekeeping', 'maintenance']);
    if (fullName.length < 2 || fullName.length > 150) return json(400, { error: 'Enter a valid staff name (2–150 characters).' }, corsHeaders);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: 'Enter a valid staff email address.' }, corsHeaders);
    if (!allowedRoles.has(role)) return json(400, { error: 'Invalid staff role.' }, corsHeaders);

<<<<<<< HEAD
    const redirectTo = Deno.env.get('CMDI_STAFF_INVITE_REDIRECT_URL') ?? 'https://newcheckin-rose.vercel.app/index.html';
=======
    const redirectTo = Deno.env.get('CMDI_STAFF_INVITE_REDIRECT_URL') ?? 'https://cmdi-hotel-check-in.vercel.app/index.html';
>>>>>>> 4b37ebf4172cb3faf9aeee4c3fb66af9e7f38305
    const { data: inviteResult, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName, role },
      redirectTo,
    });
    if (inviteError || !inviteResult.user) {
      return json(400, { error: inviteError?.message ?? 'Supabase could not create the invitation.' }, corsHeaders);
    }

    const invitedUserId = inviteResult.user.id;
    const { error: upsertError } = await adminClient.from('profiles').upsert({
      id: invitedUserId,
      full_name: fullName,
      role,
      status: 'active',
    }, { onConflict: 'id' });

    if (upsertError) {
      // Roll back the Auth invitation if profile provisioning fails.
      await adminClient.auth.admin.deleteUser(invitedUserId);
      return json(500, { error: `Invitation rolled back because profile creation failed: ${upsertError.message}` }, corsHeaders);
    }

    const { error: auditError } = await adminClient.from('audit_log').insert({
      actor_id: actor.id,
      actor_name: actorProfile.full_name ?? actor.email ?? 'Manager',
      actor_role: 'manager',
      action: 'staff_invited',
      target_type: 'staff',
      target_id: invitedUserId,
      reason: 'Manager invited a new CMDI staff account.',
      details: { email, role },
    });

    if (auditError) {
      await adminClient.from('profiles').delete().eq('id', invitedUserId);
      await adminClient.auth.admin.deleteUser(invitedUserId);
      return json(500, { error: `Invitation rolled back because audit logging failed: ${auditError.message}` }, corsHeaders);
    }

    return json(200, { ok: true, user_id: invitedUserId, email, role, message: 'Staff invitation sent.' }, corsHeaders);
  } catch (error) {
    console.error('[CMDI staff-provision]', error);
    return json(500, { error: error instanceof Error ? error.message : 'Unexpected provisioning error.' }, corsHeaders);
  }
});
>>>>>>> 782ebde588a68a0a8e9660fe8a7f35bb02d49269
