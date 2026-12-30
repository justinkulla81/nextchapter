module.exports = [
"[externals]/crypto [external] (crypto, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("crypto", () => require("crypto"));

module.exports = mod;
}),
"[externals]/next/dist/build/adapter/setup-node-env.external.js [external] (next/dist/build/adapter/setup-node-env.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/build/adapter/setup-node-env.external.js", () => require("next/dist/build/adapter/setup-node-env.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/@opentelemetry/api [external] (next/dist/compiled/@opentelemetry/api, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/@opentelemetry/api", () => require("next/dist/compiled/@opentelemetry/api"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/action-async-storage.external.js [external] (next/dist/server/app-render/action-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/action-async-storage.external.js", () => require("next/dist/server/app-render/action-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/after-task-async-storage.external.js [external] (next/dist/server/app-render/after-task-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/after-task-async-storage.external.js", () => require("next/dist/server/app-render/after-task-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-async-storage.external.js [external] (next/dist/server/app-render/work-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-async-storage.external.js", () => require("next/dist/server/app-render/work-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-unit-async-storage.external.js [external] (next/dist/server/app-render/work-unit-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-unit-async-storage.external.js", () => require("next/dist/server/app-render/work-unit-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/lib/incremental-cache/memory-cache.external.js [external] (next/dist/server/lib/incremental-cache/memory-cache.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/lib/incremental-cache/memory-cache.external.js", () => require("next/dist/server/lib/incremental-cache/memory-cache.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/lib/incremental-cache/shared-cache-controls.external.js [external] (next/dist/server/lib/incremental-cache/shared-cache-controls.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/lib/incremental-cache/shared-cache-controls.external.js", () => require("next/dist/server/lib/incremental-cache/shared-cache-controls.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/lib/incremental-cache/tags-manifest.external.js [external] (next/dist/server/lib/incremental-cache/tags-manifest.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/lib/incremental-cache/tags-manifest.external.js", () => require("next/dist/server/lib/incremental-cache/tags-manifest.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/lib/router-utils/instrumentation-globals.external.js [external] (next/dist/server/lib/router-utils/instrumentation-globals.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/lib/router-utils/instrumentation-globals.external.js", () => require("next/dist/server/lib/router-utils/instrumentation-globals.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/runtime-reacts.external.js [external] (next/dist/server/runtime-reacts.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/runtime-reacts.external.js", () => require("next/dist/server/runtime-reacts.external.js"));

module.exports = mod;
}),
"[externals]/node:async_hooks [external] (node:async_hooks, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("node:async_hooks", () => require("node:async_hooks"));

module.exports = mod;
}),
"[externals]/node:path [external] (node:path, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("node:path", () => require("node:path"));

module.exports = mod;
}),
"[externals]/node:stream [external] (node:stream, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("node:stream", () => require("node:stream"));

module.exports = mod;
}),
"[externals]/path [external] (path, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("path", () => require("path"));

module.exports = mod;
}),
"[project]/src/lib/app-top-level.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Route folders the proxy needs to know (kept in step by
// src/test/app-top-level.test.ts). A portal host that serves its app at its
// root (recruiter., coach.) sends main-site paths back to the main site, but
// its own pages win when a name is shared (/dashboard, /search).
__turbopack_context__.s([
    "APP_TOP_LEVEL",
    ()=>APP_TOP_LEVEL,
    "PORTAL_ROOT_PAGES",
    ()=>PORTAL_ROOT_PAGES
]);
const APP_TOP_LEVEL = new Set([
    '.well-known',
    'ab',
    'about',
    'after-a-layoff',
    'account-deactivated',
    'account-deletion',
    'ai-courses',
    'ai-retraining',
    'ai-skills',
    'ai-training',
    'alumni-plan',
    'api',
    'associations',
    'auth',
    'authors',
    'benefits-network-verify',
    'book',
    'call',
    'careers',
    'checkin',
    'claim',
    'claim-reference',
    'coaches',
    'coaching',
    'conferences',
    'contact',
    'credentials',
    'dashboard',
    'data',
    'demo',
    'dev-preview',
    'dossier',
    'editorial-standards',
    'embed',
    'employees',
    'employer',
    'employers',
    'events',
    'eqoveriq',
    'faq',
    'feedback-call',
    'feeds',
    'for-chambers',
    'for-coaches',
    'for-colleges',
    'for-economic-development',
    'for-managers',
    'for-organizations',
    'for-rapid-response',
    'functions',
    'funding',
    'glossary',
    'government-workforce',
    'higher-education',
    'hiring',
    'how-it-works',
    'i',
    'in',
    'industries',
    'insights',
    'job-centers',
    'jobs',
    'journeys',
    'layoffs',
    'llms-full.txt',
    'llms.txt',
    'lp',
    'mcp',
    'sitemap-index.xml',
    'sitemap-priority.xml',
    'network',
    'news',
    'niches',
    'noexperience',
    'nonprofits',
    'onboarding',
    'org-board',
    'employer-home',
    'outplacement',
    'p',
    'places',
    'prepared',
    'rankings',
    'portal-help',
    'press',
    'pricing',
    'privacy-policy',
    'recruiters',
    'ref',
    'refer',
    'reports',
    'rapid-response',
    'resources',
    'rfp-template',
    'roles',
    'salaries',
    'scam-watch',
    'scorecard',
    'search-firms',
    'security',
    'share',
    'skills',
    'start',
    'still-searching',
    'submit-resume',
    'submit-search',
    'support',
    'supporter',
    'systems',
    'talent',
    'templates',
    'terms',
    'tools',
    'top-employers',
    'topics',
    'unemployment-benefits',
    'updates',
    'vs',
    'why-stuck',
    'workforce-boards',
    'economic-development',
    'indexnow.txt'
]);
const PORTAL_ROOT_PAGES = {
    '/recruiters': new Set([
        'activity',
        'calibrate',
        'candidates',
        'dashboard',
        'export',
        'forgot-password',
        'job-board',
        'login',
        'messages',
        'pool',
        'search',
        'settings',
        'signup',
        'start',
        'talent'
    ]),
    '/support/coach': new Set([
        'access',
        'activity',
        'booking',
        'caseload',
        'clients',
        'export',
        'forgot-password',
        'google',
        'invite',
        'invite-client',
        'login',
        'messages',
        'settings',
        'signup'
    ])
};
}),
"[project]/src/lib/auth/member-marker.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "MEMBER_MARKER_COOKIE",
    ()=>MEMBER_MARKER_COOKIE,
    "MEMBER_MARKER_MAX_AGE_SECONDS",
    ()=>MEMBER_MARKER_MAX_AGE_SECONDS,
    "MEMBER_NAME_COOKIE",
    ()=>MEMBER_NAME_COOKIE,
    "decodeMemberName",
    ()=>decodeMemberName,
    "encodeMemberName",
    ()=>encodeMemberName,
    "isMemberSessionCookie",
    ()=>isMemberSessionCookie,
    "markerDomain",
    ()=>markerDomain,
    "memberStatus",
    ()=>memberStatus
]);
// A member's login cookie belongs to the candidate host only (candidate.<site>; cookies are host-only so each portal's
// session stays apart, src/lib/portal-hosts.ts), so the main site never sees it. This marker is how the main site
// knows a browser belongs to a member: a flag, not a credential, set on the whole site when the member's session is
// seen on a portal request. It carries nothing a person could log in with, and it is never set from something a visitor
// types (an email typed on a public page would let anyone find out who is a member). The main site uses it to send
// the member into the portal (src/lib/jobs/portal-job-redirect.ts); if their session has expired, they log in once and
// come back to the same page. No server-only imports: the proxy reads this.
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/supabase/portal.ts [middleware] (ecmascript)");
;
const MEMBER_MARKER_COOKIE = 'nc_member';
const MEMBER_NAME_COOKIE = 'nc_member_name';
const NAME_MAX = 40;
function encodeMemberName(name) {
    return encodeURIComponent(name.trim().slice(0, NAME_MAX));
}
function decodeMemberName(value) {
    if (!value) return null;
    try {
        const name = decodeURIComponent(value).trim().slice(0, NAME_MAX);
        return name || null;
    } catch  {
        return null;
    }
}
const MEMBER_MARKER_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
const PORTAL_NAMES = new Set(Object.values(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["PORTAL_COOKIE_NAMES"]));
function isMemberSessionCookie(name) {
    const base = name.replace(/\.\d+$/, '');
    return base.startsWith('sb-') && base.endsWith('auth-token') && !PORTAL_NAMES.has(base);
}
function memberStatus(cookies) {
    return {
        session: cookies.some((c)=>isMemberSessionCookie(c.name)),
        marker: cookies.some((c)=>c.name === MEMBER_MARKER_COOKIE)
    };
}
function markerDomain(appUrl) {
    try {
        const host = new URL(appUrl || '').hostname;
        return host && host !== 'localhost' && !/^[\d.]+$/.test(host) ? host.replace(/^www\./, '') : undefined;
    } catch  {
        return undefined;
    }
}
}),
"[project]/src/lib/higher-ed/workspaces.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Higher Ed portal workspaces (spec §4). One typed, data-driven config: the
// rail, the tabs and requireWorkspace() all read this, so a V2 workspace is
// one more entry here, never a code change elsewhere. No 'server-only' —
// the client-side rail renders from it too. It is presentation and routing
// config; authorization happens in requireWorkspace() on the server.
__turbopack_context__.s([
    "ALL_TOKENS",
    ()=>ALL_TOKENS,
    "DEMO_PERSONAS",
    ()=>DEMO_PERSONAS,
    "EMPLOYER_ROLES",
    ()=>EMPLOYER_ROLES,
    "EMPLOYER_ROLE_LABELS",
    ()=>EMPLOYER_ROLE_LABELS,
    "MOVED_TABS",
    ()=>MOVED_TABS,
    "OFFICE_NAME_MAX",
    ()=>OFFICE_NAME_MAX,
    "ORG_TYPE_LABELS",
    ()=>ORG_TYPE_LABELS,
    "RENAMABLE_OFFICES",
    ()=>RENAMABLE_OFFICES,
    "SAME_SCREEN_HOME",
    ()=>SAME_SCREEN_HOME,
    "STAFF_ROLE_LABELS",
    ()=>STAFF_ROLE_LABELS,
    "TIER_LABELS",
    ()=>TIER_LABELS,
    "V1_WORKSPACE_KEYS",
    ()=>V1_WORKSPACE_KEYS,
    "WORKFORCE_SECTIONS",
    ()=>WORKFORCE_SECTIONS,
    "WORKFORCE_STAFF_ROLES",
    ()=>WORKFORCE_STAFF_ROLES,
    "WORKSPACES",
    ()=>WORKSPACES,
    "auditPortalOf",
    ()=>auditPortalOf,
    "brandingEditPath",
    ()=>brandingEditPath,
    "demoPersonaTokens",
    ()=>demoPersonaTokens,
    "demoPersonasFor",
    ()=>demoPersonasFor,
    "employerCan",
    ()=>employerCan,
    "getWorkspace",
    ()=>getWorkspace,
    "getWorkspaceByPath",
    ()=>getWorkspaceByPath,
    "isReadOnlyIn",
    ()=>isReadOnlyIn,
    "isWorkforceSection",
    ()=>isWorkforceSection,
    "labelFor",
    ()=>labelFor,
    "lockedWorkspacesFor",
    ()=>lockedWorkspacesFor,
    "officeLabel",
    ()=>officeLabel,
    "officeNamesOf",
    ()=>officeNamesOf,
    "orgBasePath",
    ()=>orgBasePath,
    "orgHostKindOf",
    ()=>orgHostKindOf,
    "orgKindOf",
    ()=>orgKindOf,
    "regionSectionLabel",
    ()=>regionSectionLabel,
    "sectionHomeOf",
    ()=>sectionHomeOf,
    "sourceChain",
    ()=>sourceChain,
    "staffRoleLabel",
    ()=>staffRoleLabel,
    "tabForOrgType",
    ()=>tabForOrgType,
    "tabVisible",
    ()=>tabVisible,
    "tabsFor",
    ()=>tabsFor,
    "tierIncludes",
    ()=>tierIncludes,
    "workspaceFeaturesOf",
    ()=>workspaceFeaturesOf,
    "workspacesFor",
    ()=>workspacesFor
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/org-hosts.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$regions$2f$program$2d$org$2d$types$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/regions/program-org-types.ts [middleware] (ecmascript)");
;
;
const EMPLOYER_ROLES = [
    'hiring',
    'outplacement',
    'learning',
    'grants',
    'workforce',
    'colleges'
];
const EMPLOYER_ROLE_LABELS = {
    hiring: 'Hiring',
    outplacement: 'Outplacement',
    learning: 'Learning and development',
    grants: 'Grants and RFPs',
    workforce: 'Workforce development partnerships',
    colleges: 'College partnerships'
};
const employerCan = (tokens, role)=>tokens.has('EMPLOYER') || tokens.has(`EMPLOYER:${role}`);
const tabForOrgType = (t, orgType)=>!t.orgTypes || !!orgType && t.orgTypes.includes(orgType);
const labelFor = (x, kind)=>kind === 'workforce' && x.workforceLabel ? x.workforceLabel : x.label;
const orgKindOf = (t)=>!t || t === 'COLLEGE' ? 'college' : 'workforce';
const auditPortalOf = (t)=>orgKindOf(t) === 'workforce' ? 'WORKFORCE' : 'HIGHER_ED';
const orgHostKindOf = (t)=>orgKindOf(t) === 'workforce' ? 'workforce' : 'highered';
const orgBasePath = (slug, t)=>(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgAppPath"])(slug, orgHostKindOf(t));
const ORG_TYPE_LABELS = {
    COLLEGE: 'College or university',
    WORKFORCE_BOARD: 'Workforce board',
    ECONOMIC_DEVELOPMENT: 'Economic development',
    CHAMBER: 'Chamber of commerce',
    COMMUNITY_ORG: 'Community organization'
};
// Who can post alumni-only jobs and manage target companies matches
// src/lib/institution/permissions.ts (the capability map is the source of
// truth for the actions; these lists only decide which tabs show).
const POST_JOBS = [
    'INSTITUTION_ADMIN',
    'CAREER_SERVICES',
    'EMPLOYER_RELATIONS',
    'ALUMNI_RELATIONS'
];
const TARGET_COMPANIES = [
    'INSTITUTION_ADMIN',
    'CAREER_SERVICES',
    'EMPLOYER_RELATIONS'
];
// The Workforce Hub's own pages (funding with partners and match, partners by type, feed) keep the roles they were built for.
const WFHUB_OWN = [
    'INSTITUTION_ADMIN',
    'WORKFORCE_PARTNER',
    'VIEWER:wfhub'
];
// A workforce organization's sections open for anyone who opens one of the hubs their screens come from; each tab then shows only
// to someone who can open its own hub (`from`).
const SECTION_ROLES = [
    'INSTITUTION_ADMIN',
    'WORKFORCE_PARTNER',
    'CAREER_SERVICES',
    'EMPLOYER_RELATIONS',
    'VIEWER:hub',
    'VIEWER:wfhub',
    'VIEWER:partnerhub',
    'VIEWER:business',
    'VIEWER:education'
];
const WORKSPACES = [
    {
        key: 'candidate',
        label: 'Candidate',
        // What a participant sees, for a workforce customer.
        workforceLabel: 'Participant view',
        icon: 'GraduationCap',
        release: 'V1',
        requiredRoles: [
            'MEMBER'
        ],
        homePath: 'candidate',
        tabs: [
            {
                key: 'home',
                label: 'Home',
                comingIn: null
            },
            // A workforce participant's own NextChapter account lists the organization under Network › Groups.
            {
                key: 'groups',
                label: 'Groups',
                comingIn: null,
                orgKind: 'workforce'
            },
            {
                key: 'jobs',
                label: 'Jobs & projects',
                comingIn: null,
                modules: [
                    'alumniJobs',
                    'projects'
                ],
                orgKind: 'college'
            },
            // Internships live only in the college portal, never on the member job board.
            {
                key: 'internships',
                label: 'Internships',
                comingIn: null,
                modules: [
                    'internships'
                ],
                orgKind: 'college'
            },
            {
                key: 'network',
                label: 'People',
                comingIn: null,
                orgKind: 'college'
            },
            {
                key: 'mentors',
                label: 'Mentoring',
                comingIn: null,
                modules: [
                    'mentors',
                    'mentoringCohorts'
                ],
                orgKind: 'college'
            },
            {
                key: 'programs',
                label: 'Learn',
                comingIn: null,
                modules: [
                    'programs',
                    'courseAuditing'
                ]
            },
            {
                key: 'giveback',
                label: 'Give back',
                comingIn: null,
                modules: [
                    'volunteer',
                    'giveBack',
                    'askAlumni'
                ],
                orgKind: 'college'
            },
            {
                key: 'coaching',
                label: 'Coaching',
                comingIn: null
            },
            {
                key: 'privacy',
                label: 'Privacy',
                comingIn: null
            },
            // A workforce demo's featured participant (Chris) shows his own search, page by page (owner, 2026-12-07;
            // src/components/higher-ed/screens-demo-chris.tsx). Demo only: a real participant's search lives in their own account.
            {
                key: 'strategy',
                label: 'Search strategy',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            },
            {
                key: 'week',
                label: 'Your week',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            },
            {
                key: 'jobsforyou',
                label: 'Jobs for you',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            },
            {
                key: 'agent',
                label: 'Search agent',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            },
            {
                key: 'people',
                label: 'People',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            },
            {
                key: 'benefits',
                label: 'From your communities',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            },
            {
                key: 'wioa',
                label: 'Training funds (WIOA)',
                comingIn: null,
                demoOnly: true,
                orgKind: 'workforce'
            }
        ]
    },
    {
        key: 'alumni',
        label: 'Alumni Relations',
        icon: 'Users',
        release: 'V1',
        requiredRoles: [
            'ALUMNI_RELATIONS',
            'INSTITUTION_ADMIN',
            'VIEWER:alumni'
        ],
        homePath: 'alumni',
        orgKind: 'college',
        tabs: [
            {
                key: 'home',
                label: 'Home',
                comingIn: null
            },
            {
                key: 'members',
                label: 'Members',
                comingIn: null
            },
            {
                key: 'jobs',
                label: 'Alumni jobs',
                comingIn: null,
                requiredRoles: POST_JOBS,
                hideWhenWorkspace: 'career'
            },
            {
                key: 'region',
                label: 'Local market',
                comingIn: null
            },
            {
                key: 'outreach',
                label: 'Outreach',
                comingIn: null
            },
            {
                key: 'mentors',
                label: 'Mentoring',
                comingIn: null
            },
            {
                key: 'events',
                label: 'Events',
                comingIn: null
            },
            {
                key: 'community',
                label: 'Groups, news & posts',
                comingIn: null
            },
            {
                key: 'volunteers',
                label: 'Volunteers',
                comingIn: null
            },
            {
                key: 'connect',
                label: 'Circles, fairs & class notes',
                comingIn: null
            },
            {
                key: 'engagement',
                label: 'Engagement',
                comingIn: null
            },
            {
                key: 'data',
                label: 'Alumni data',
                comingIn: null
            },
            // Layoffs come last: the workspace starts with what is going well (src/lib/higher-ed/workspaces.ts, owner rule 2026-10-27).
            {
                key: 'layoffs',
                label: 'Layoff alerts',
                comingIn: null
            }
        ]
    },
    {
        key: 'development',
        label: 'Development',
        icon: 'HandCoins',
        release: 'V1',
        requiredRoles: [
            'DEVELOPMENT',
            'INSTITUTION_ADMIN',
            'VIEWER:development'
        ],
        homePath: 'development',
        minTier: 'ADVANCEMENT',
        orgKind: 'college',
        tabs: [
            {
                key: 'home',
                label: 'ROI dashboard',
                comingIn: null
            },
            {
                key: 'transition',
                label: 'In transition',
                comingIn: null
            },
            {
                key: 'signals',
                label: 'Signals',
                comingIn: null
            },
            // The university's one fund and its whole-roster data exchange stay with the whole institution.
            {
                key: 'fund',
                label: 'Resilience Fund',
                comingIn: null,
                institutionOnly: true,
                pitchHidden: true
            },
            {
                key: 'grants',
                label: 'Grants and RFPs',
                comingIn: null,
                pitchHidden: true
            },
            {
                key: 'crm',
                label: 'CRM exchange',
                comingIn: null,
                institutionOnly: true,
                pitchHidden: true
            }
        ]
    },
    {
        key: 'career',
        label: 'Career Services',
        icon: 'Compass',
        release: 'V1',
        // Coaches (a college's own) share the counselors' view of assigned members.
        requiredRoles: [
            'CAREER_SERVICES',
            'EMPLOYER_RELATIONS',
            'COACH',
            'INSTITUTION_ADMIN',
            'VIEWER:career'
        ],
        homePath: 'career',
        orgKind: 'college',
        tabs: [
            {
                key: 'home',
                label: 'Caseload',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'COACH',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'coaching',
                label: 'Coaching',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'COACH',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'jobs',
                label: 'Alumni jobs',
                comingIn: null,
                requiredRoles: POST_JOBS
            },
            {
                key: 'companies',
                label: 'Target companies',
                comingIn: null,
                requiredRoles: TARGET_COMPANIES
            },
            {
                key: 'recruiting',
                label: 'Recruiting & internships',
                comingIn: null,
                requiredRoles: TARGET_COMPANIES
            },
            {
                key: 'outcomes',
                label: 'Outcomes',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'nen',
                label: 'AI skills challenge',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'bridge',
                label: 'Skills bridge',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ],
                hideWhenWorkspace: 'execed'
            },
            {
                key: 'checkins',
                label: 'Check-ins',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'students',
                label: 'Student tools',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'internships',
                label: 'Internships',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'COACH',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ]
            },
            {
                key: 'circles',
                label: 'Circles & career fairs',
                comingIn: null,
                requiredRoles: [
                    'CAREER_SERVICES',
                    'COACH',
                    'INSTITUTION_ADMIN',
                    'VIEWER:career'
                ],
                hideWhenWorkspace: 'alumni'
            },
            {
                key: 'region',
                label: 'Local market',
                comingIn: null,
                hideWhenWorkspace: 'alumni'
            },
            {
                key: 'employers',
                label: 'Employers',
                comingIn: null
            }
        ]
    },
    {
        key: 'ventures',
        label: 'Entrepreneurship',
        icon: 'Rocket',
        release: 'V1',
        // The center's own staff act on it; the other offices and faculty read the same list (one view of an alum's venture for every office).
        requiredRoles: [
            'ENTREPRENEURSHIP',
            'INSTITUTION_ADMIN',
            'ALUMNI_RELATIONS',
            'DEVELOPMENT',
            'CAREER_SERVICES',
            'EXEC_ED',
            'FACULTY',
            'VIEWER:ventures'
        ],
        homePath: 'ventures',
        minTier: 'INSTITUTION',
        orgKind: 'college',
        tabs: [
            {
                key: 'home',
                label: 'Founders',
                comingIn: null
            }
        ]
    },
    {
        key: 'teaching',
        label: 'Teaching',
        icon: 'Presentation',
        release: 'V1',
        requiredRoles: [
            'FACULTY',
            'EXEC_ED',
            'INSTITUTION_ADMIN',
            'VIEWER:teaching'
        ],
        homePath: 'teaching',
        minTier: 'INSTITUTION',
        orgKind: 'college',
        tabs: [
            {
                key: 'home',
                label: 'Courses',
                comingIn: null
            },
            {
                key: 'faculty',
                label: 'Faculty',
                comingIn: null
            },
            {
                key: 'capstones',
                label: 'Employer capstones',
                comingIn: null
            },
            {
                key: 'auditors',
                label: 'Alumni auditors',
                comingIn: null,
                pitchHidden: true
            },
            {
                key: 'groups',
                label: 'Industry groups',
                comingIn: null,
                pitchHidden: true
            }
        ]
    },
    {
        key: 'execed',
        label: 'Exec Ed',
        icon: 'BookOpen',
        release: 'V1',
        requiredRoles: [
            'EXEC_ED',
            'FACULTY',
            'INSTITUTION_ADMIN',
            'VIEWER:execed'
        ],
        homePath: 'execed',
        minTier: 'INSTITUTION',
        tabs: [
            {
                key: 'home',
                label: 'Programs',
                comingIn: null
            },
            {
                key: 'enrollments',
                label: 'Enrollments',
                comingIn: null
            },
            {
                key: 'clients',
                label: 'Corporate clients',
                comingIn: null
            },
            {
                key: 'bridge',
                label: 'Skills bridge',
                comingIn: null
            }
        ]
    },
    {
        // Academic affairs (owner, 2026-11-18): every major the college awards against the job market, nationally and in its own
        // state, beside similar colleges. Institution tier only.
        key: 'academic',
        label: 'Academic Affairs',
        icon: 'TrendingUp',
        release: 'V1',
        requiredRoles: [
            'ACADEMIC_AFFAIRS',
            'INSTITUTION_ADMIN',
            'VIEWER:academic'
        ],
        homePath: 'academic',
        minTier: 'INSTITUTION',
        orgKind: 'college',
        // Insights first: what the college cannot see from its own records (owner, 2026-11-18). Its own federal figures follow as reference.
        tabs: [
            {
                key: 'home',
                label: 'Alumni at risk',
                comingIn: null,
                group: 'Insights'
            },
            {
                key: 'skills',
                label: 'Skills gaps',
                comingIn: null,
                group: 'Insights'
            },
            {
                key: 'employers',
                label: 'Employers hiring nearby',
                comingIn: null,
                group: 'Insights'
            },
            {
                key: 'retraining',
                label: 'Retraining demand',
                comingIn: null,
                group: 'Insights'
            },
            {
                key: 'programs',
                label: 'Programs vs. market',
                comingIn: null,
                group: 'Reference'
            },
            {
                key: 'state',
                label: 'Your state',
                comingIn: null,
                group: 'Reference'
            },
            {
                key: 'peers',
                label: 'Peers',
                comingIn: null,
                group: 'Reference'
            }
        ]
    },
    {
        key: 'employer',
        label: 'Employer',
        // A workforce org's member company: its layoffs, its people, its hiring.
        workforceLabel: 'Employer view',
        icon: 'Building2',
        release: 'V1',
        // A member company's people each see their part (hiring or outplacement); its main login sees all of it.
        requiredRoles: [
            'EMPLOYER',
            'EMPLOYER:hiring',
            'EMPLOYER:outplacement',
            'EMPLOYER:learning',
            'EMPLOYER:grants',
            'EMPLOYER:workforce',
            'EMPLOYER:colleges'
        ],
        homePath: 'employer',
        tabs: [
            {
                key: 'overview',
                label: 'Overview',
                comingIn: null,
                orgKind: 'workforce'
            },
            {
                key: 'home',
                label: 'Shared Dossiers',
                workforceLabel: 'Hiring',
                comingIn: null,
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            {
                key: 'page',
                label: 'Employer page and roles',
                workforceLabel: 'Jobs you post',
                comingIn: null,
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            // The light applicant tracker (Hiring plan and up) and the company's plan (src/lib/employer/hiring-plans.ts, owner 2026-12-21).
            {
                key: 'applicants',
                label: 'Applicants',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            // Hiring tools (src/lib/employer/pro-tools-server.ts); each tab shows what it is and the plan that has it when locked.
            {
                key: 'talent',
                label: 'Talent search',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            {
                key: 'careers',
                label: 'Careers page',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            {
                key: 'market',
                label: 'Pay and new hires',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            {
                key: 'team',
                label: 'Colleagues and sites',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            {
                key: 'plan',
                label: 'Your plan',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:hiring'
                ]
            },
            // Layoff support comes last: the workspace starts with hiring and jobs.
            {
                key: 'support',
                label: 'Layoff support',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:outplacement'
                ]
            },
            // L&D: ask the organization for training, against what local jobs ask for.
            {
                key: 'training',
                label: 'Training',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:learning'
                ]
            },
            // Grants and RFPs: the organization's applications that name the company, and support it offers.
            {
                key: 'grants',
                label: 'Grants and RFPs',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:grants'
                ]
            },
            // Workforce development: apprenticeships, on-the-job training, work experience, job-center hiring events, sector partnerships.
            {
                key: 'workforce',
                label: 'Workforce partnerships',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:workforce'
                ]
            },
            // Higher ed: internships, student projects, advisory boards, curriculum review, speakers, with colleges near the region.
            {
                key: 'colleges',
                label: 'College partnerships',
                comingIn: null,
                orgKind: 'workforce',
                requiredRoles: [
                    'EMPLOYER',
                    'EMPLOYER:colleges'
                ]
            }
        ]
    },
    // ── A workforce organization's 9 sections (owner, 2026-12-22) ─────────────────────────────────────────────────────────────
    // Each tab names the screen it shows with `from` (the hub that holds it: access, plan locks and server actions stay there).
    // `group` is the sub-section; a sub-section with several pages lists them under it in the rail. Tabs with `feature` show only
    // when the organization switched that feature on (Settings › Features). Old hub addresses redirect here (sectionHomeOf).
    {
        key: 'orghome',
        label: 'Home',
        icon: 'Home',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'home',
        orgKind: 'workforce',
        does: 'Start the day: what needs you now.',
        tabs: [
            {
                key: 'needs',
                label: 'Needs you',
                comingIn: null,
                group: 'Needs you',
                from: {
                    workspace: 'hub',
                    tab: 'home'
                },
                does: 'Layoffs nobody has contacted, relocators waiting for a reply, member jobs to approve and help requests. Each item has one button for the next step.'
            },
            {
                key: 'setup',
                label: 'Setup checklist',
                comingIn: null,
                group: 'Setup checklist',
                from: {
                    workspace: 'admin',
                    tab: 'home'
                },
                does: 'What is left to set up: your region, members, partners, staff and a first campaign.'
            },
            {
                key: 'activity',
                label: 'Activity',
                comingIn: null,
                group: 'Activity',
                from: {
                    workspace: 'hub',
                    tab: 'happening'
                },
                does: 'Everything that happened, newest first.'
            }
        ]
    },
    {
        key: 'talent',
        label: 'Talent',
        icon: 'Users',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'talent',
        orgKind: 'workforce',
        does: 'Bring people here and help them land.',
        tabs: [
            {
                key: 'candidates',
                label: 'Candidates',
                comingIn: null,
                group: 'Candidates',
                from: {
                    workspace: 'hub',
                    tab: 'participants'
                },
                does: 'Everyone who joined through you, by situation: moving here, laid off, new graduate, employed and looking.'
            },
            {
                key: 'relocators',
                label: 'Relocators',
                comingIn: null,
                group: 'Relocators',
                from: {
                    workspace: 'hub',
                    tab: 'relocators'
                },
                does: 'People moving here who asked for help. Match them to jobs, introduce them to a member employer or hand them to a partner, and track them to hired and moved.'
            },
            {
                key: 'campaigns',
                label: 'Campaigns',
                comingIn: null,
                group: 'Campaigns',
                from: {
                    workspace: 'wfhub',
                    tab: 'board'
                },
                does: 'Make a link for each ad, post, email or event, then see the visits, sign-ups and help requests each one brings.'
            },
            {
                key: 'skills',
                label: 'Skills gaps',
                comingIn: null,
                group: 'Skills',
                from: {
                    workspace: 'hub',
                    tab: 'skillsgap'
                },
                does: 'What your candidates can do against what local employers ask for.'
            },
            {
                key: 'snapshot',
                label: 'Talent snapshot',
                comingIn: null,
                group: 'Skills',
                from: {
                    workspace: 'hub',
                    tab: 'talent'
                },
                does: 'Your candidates by function and level, as counts with no names, to share with an employer.'
            },
            {
                key: 'internships',
                label: 'Internships',
                comingIn: null,
                group: 'Internships',
                feature: 'internships',
                does: 'Student internships with member employers.'
            },
            {
                key: 'retention',
                label: 'Retention',
                comingIn: null,
                group: 'Retention',
                feature: 'retention',
                from: {
                    workspace: 'hub',
                    tab: 'local'
                },
                does: 'Check-ins with people who landed, and the share who stayed in the region.'
            },
            {
                key: 'outplacement',
                label: 'Outplacement',
                comingIn: null,
                group: 'Outplacement',
                feature: 'outplacement',
                demoOnly: true,
                from: {
                    workspace: 'hub',
                    tab: 'benefits'
                },
                does: 'Help for one employer’s laid-off staff: seats, a benefits guide and coaching.'
            },
            {
                key: 'coach',
                label: 'Coach view',
                comingIn: null,
                group: 'Coach view',
                feature: 'coaching',
                demoOnly: true,
                from: {
                    workspace: 'hub',
                    tab: 'coach'
                },
                does: 'A coach’s view of the clients who chose to share their search.'
            },
            {
                key: 'rapid',
                label: 'Rapid response',
                comingIn: null,
                group: 'Rapid response',
                feature: 'rapidResponse',
                from: {
                    workspace: 'hub',
                    tab: 'responses'
                },
                does: 'Federal job-training offers for a layoff, with a public sign-up page.'
            },
            {
                key: 'wioa',
                label: 'WIOA participants',
                comingIn: null,
                group: 'Rapid response',
                feature: 'rapidResponse',
                from: {
                    workspace: 'hub',
                    tab: 'wioa'
                },
                does: 'The WIOA case list: participants, completions and placements.'
            },
            {
                key: 'intake',
                label: 'WIOA intake',
                comingIn: null,
                group: 'Rapid response',
                feature: 'rapidResponse',
                demoOnly: true,
                from: {
                    workspace: 'hub',
                    tab: 'intake'
                },
                does: 'Intake before the first meeting.'
            },
            {
                key: 'layoffdata',
                label: 'Layoff data feed',
                comingIn: null,
                group: 'Rapid response',
                feature: 'rapidResponse',
                from: {
                    workspace: 'wfhub',
                    tab: 'layoffdata'
                },
                does: 'Layoff notices for your region as a download, or sent to your own systems.'
            },
            {
                key: 'cohorts',
                label: 'Cohorts',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'hub',
                    tab: 'cohorts'
                },
                does: 'Groups defined by a rule (industry, level, weeks out of work), filled automatically, shown as counts.'
            },
            {
                key: 'nen',
                label: 'AI skills challenge',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'hub',
                    tab: 'nen'
                },
                does: 'Invite a group to the AI skills challenge, then see who finished and their scores.'
            },
            {
                key: 'catalog',
                label: 'Training catalog',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'education',
                    tab: 'catalog'
                },
                does: 'Training from colleges and providers that you offer people.'
            },
            {
                key: 'assign',
                label: 'Assign',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'education',
                    tab: 'assign'
                },
                does: 'Rules that send groups of people to training.'
            },
            {
                key: 'coverage',
                label: 'Gaps and coverage',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'education',
                    tab: 'gaps'
                },
                does: 'Skills local jobs ask for against the training on offer.'
            },
            {
                key: 'programs',
                label: 'Your programs',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'education',
                    tab: 'programs'
                },
                does: 'Your own training programs.'
            },
            {
                key: 'enrollments',
                label: 'Enrollments',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'education',
                    tab: 'enrollments'
                },
                does: 'Cohorts and attendance in your programs.'
            },
            {
                key: 'etpl',
                label: 'Eligible training list',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'education',
                    tab: 'etpl'
                },
                does: 'Your programs on the state’s eligible training provider list.'
            },
            {
                key: 'clients',
                label: 'Corporate clients',
                comingIn: null,
                group: 'Programs',
                feature: 'programs',
                from: {
                    workspace: 'hub',
                    tab: 'clients'
                },
                does: 'Employers that buy training seats.'
            }
        ]
    },
    {
        key: 'jobs',
        label: 'Jobs',
        icon: 'Briefcase',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'jobs',
        orgKind: 'workforce',
        does: 'The jobs people can apply for.',
        tabs: [
            {
                key: 'all',
                label: 'All jobs',
                comingIn: null,
                group: 'All jobs',
                from: {
                    workspace: 'hub',
                    tab: 'regionjobs'
                },
                does: 'Every open job in the region, read from employers’ own career sites. Feature a job or tag it relocation-friendly.'
            },
            {
                key: 'approve',
                label: 'To approve',
                comingIn: null,
                group: 'To approve',
                from: {
                    workspace: 'hub',
                    tab: 'employerjobs'
                },
                does: 'Jobs your member employers posted, waiting for your OK.'
            },
            {
                key: 'ours',
                label: 'Our jobs',
                comingIn: null,
                group: 'Our jobs',
                from: {
                    workspace: 'hub',
                    tab: 'groupjobs'
                },
                does: 'Jobs you add yourself, and relocation tags on any job.'
            },
            {
                key: 'board',
                label: 'Board curation',
                comingIn: null,
                group: 'Job board',
                from: {
                    workspace: 'hub',
                    tab: 'boardcuration'
                },
                does: 'Choose which employers your public job board shows, and pin jobs.'
            },
            {
                key: 'newsletter',
                label: 'Newsletter and posts',
                comingIn: null,
                group: 'Job board',
                from: {
                    workspace: 'hub',
                    tab: 'boardnews'
                },
                does: 'A monthly block of top jobs and three social posts to copy into your own newsletter and accounts. Nothing is sent from here.'
            }
        ]
    },
    {
        key: 'employers',
        label: 'Employers',
        icon: 'Building2',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'employers',
        orgKind: 'workforce',
        does: 'The companies you serve.',
        tabs: [
            {
                key: 'members',
                label: 'Members',
                comingIn: null,
                group: 'Members',
                from: {
                    workspace: 'hub',
                    tab: 'companies'
                },
                does: 'Your member roster: contacts, hiring status, invitations to their employer view.'
            },
            {
                key: 'plans',
                label: 'Plans and directory',
                comingIn: null,
                group: 'Members',
                from: {
                    workspace: 'hub',
                    tab: 'plans'
                },
                does: 'Each member’s plan, the member rate, sponsorships and the public member directory.'
            },
            {
                key: 'value',
                label: 'Member value report',
                comingIn: null,
                group: 'Members',
                from: {
                    workspace: 'hub',
                    tab: 'membervalue'
                },
                does: 'The quarterly “what your membership got you” report each member gets.'
            },
            {
                key: 'hiring',
                label: 'Hiring',
                comingIn: null,
                group: 'Hiring',
                from: {
                    workspace: 'business',
                    tab: 'employers'
                },
                does: 'Who is hiring most here, and for what roles.'
            },
            {
                key: 'layoffs',
                label: 'Layoffs',
                comingIn: null,
                group: 'Layoffs',
                from: {
                    workspace: 'hub',
                    tab: 'layoffs'
                },
                does: 'Local layoffs: reach out to the employer, offer help and track the answer.'
            },
            {
                key: 'introductions',
                label: 'Introductions',
                comingIn: null,
                group: 'Introductions',
                from: {
                    workspace: 'hub',
                    tab: 'relocators'
                },
                does: 'Every person you introduced to an employer, and where it stands.'
            },
            {
                key: 'leads',
                label: 'Expansion leads',
                comingIn: null,
                group: 'Business attraction',
                feature: 'businessAttraction',
                from: {
                    workspace: 'business',
                    tab: 'leads'
                },
                does: 'Companies in the news for expanding, and the fastest-growing employers posting jobs.'
            },
            {
                key: 'pitch',
                label: 'Pitch builder',
                comingIn: null,
                group: 'Business attraction',
                feature: 'businessAttraction',
                from: {
                    workspace: 'business',
                    tab: 'pitch'
                },
                does: 'A printable one-page pitch for a named company, built from your region’s data.'
            }
        ]
    },
    {
        key: 'partners',
        label: 'Partners',
        icon: 'Handshake',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'partners',
        orgKind: 'workforce',
        does: 'The organizations you work with: invite them, share a view, refer.',
        tabs: [
            {
                key: 'universities',
                label: 'Universities',
                comingIn: null,
                group: 'Universities',
                from: {
                    workspace: 'partnerhub',
                    tab: 'ecosystem'
                },
                does: 'Colleges, universities and training providers: invite one, confirm it when it asks to join, refer people.'
            },
            {
                key: 'views',
                label: 'Share a view',
                comingIn: null,
                group: 'Universities',
                from: {
                    workspace: 'partnerhub',
                    tab: 'views'
                },
                does: 'Read-only links that show a college or employer what you share with it.'
            },
            {
                key: 'workforce',
                label: 'Workforce',
                comingIn: null,
                group: 'Workforce',
                from: {
                    workspace: 'partnerhub',
                    tab: 'ecosystem'
                },
                does: 'The workforce board and job centers: invite them, and refer laid-off workers for training money.'
            },
            {
                key: 'other',
                label: 'Other organizations',
                comingIn: null,
                group: 'Other organizations',
                from: {
                    workspace: 'partnerhub',
                    tab: 'ecosystem'
                },
                does: 'Economic development, community groups, funders and employers that are not members.'
            },
            {
                key: 'suggested',
                label: 'Suggested to invite',
                comingIn: null,
                group: 'Other organizations',
                from: {
                    workspace: 'partnerhub',
                    tab: 'network'
                },
                does: 'Organizations near you that we found; tick the ones to invite.'
            },
            {
                key: 'related',
                label: 'Related organizations',
                comingIn: null,
                group: 'Other organizations',
                from: {
                    workspace: 'partnerhub',
                    tab: 'related'
                },
                does: 'Other organizations with NextChapter pages that you link to.'
            },
            {
                key: 'connections',
                label: 'Connected organizations',
                comingIn: null,
                group: 'Other organizations',
                from: {
                    workspace: 'admin',
                    tab: 'connections'
                },
                does: 'Portals connected to yours.'
            },
            {
                key: 'referrals',
                label: 'Referrals',
                comingIn: null,
                group: 'Referrals',
                from: {
                    workspace: 'partnerhub',
                    tab: 'referrals'
                },
                does: 'Needs you handed to a partner, never a named person, and their answers.'
            },
            {
                key: 'groups',
                label: 'Partner groups',
                comingIn: null,
                group: 'Referrals',
                from: {
                    workspace: 'partnerhub',
                    tab: 'groups'
                },
                does: 'Groups of partners (a council, a funders table) with their updates.'
            }
        ]
    },
    {
        key: 'market',
        label: 'Market',
        icon: 'TrendingUp',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'market',
        orgKind: 'workforce',
        does: 'How your region compares, and where to recruit.',
        tabs: [
            {
                key: 'hiring',
                label: 'Hiring trends',
                comingIn: null,
                group: 'Data',
                from: {
                    workspace: 'hub',
                    tab: 'hiring'
                },
                does: 'Open and new jobs by month, top employers and roles, by county.'
            },
            {
                key: 'local',
                label: 'Local market',
                comingIn: null,
                group: 'Data',
                from: {
                    workspace: 'hub',
                    tab: 'region'
                },
                does: 'Unemployment, income, top employers, nearby layoffs and job centers.'
            },
            {
                key: 'ai',
                label: 'AI and your workforce',
                comingIn: null,
                group: 'Data',
                from: {
                    workspace: 'hub',
                    tab: 'aiwork'
                },
                does: 'How much local work AI already touches, and what AI skills pay.'
            },
            {
                key: 'peers',
                label: 'Peers',
                comingIn: null,
                group: 'Peers',
                from: {
                    workspace: 'hub',
                    tab: 'compare'
                },
                does: 'Your region against the peer metros you choose; add or remove peers, and see what peers do that you could.'
            },
            {
                key: 'elsewhere',
                label: 'Layoffs elsewhere',
                comingIn: null,
                group: 'Layoffs elsewhere',
                from: {
                    workspace: 'hub',
                    tab: 'industries'
                },
                does: 'Layoffs in other places whose workers fit your jobs, each with a kit to start a campaign.'
            }
        ]
    },
    {
        key: 'region',
        // Shown as the organization's own region name ("Louisville"): regionSectionLabel.
        label: 'Our region',
        icon: 'MapPin',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'region',
        orgKind: 'workforce',
        does: 'What the region offers, kept current.',
        tabs: [
            {
                key: 'grants',
                label: 'Grants to apply for',
                comingIn: null,
                group: 'Funding',
                from: {
                    workspace: 'wfhub',
                    tab: 'grantlist'
                },
                does: 'Federal, state and foundation grants that fit your work.'
            },
            {
                key: 'applications',
                label: 'Applications',
                comingIn: null,
                group: 'Funding',
                feature: 'grantApplications',
                from: {
                    workspace: 'wfhub',
                    tab: 'applications'
                },
                does: 'The grants you are applying for, and partners’ match money.'
            },
            {
                key: 'benefits',
                label: 'Benefits and resources',
                comingIn: null,
                group: 'Benefits and resources',
                from: {
                    workspace: 'hub',
                    tab: 'newcomers'
                },
                does: 'Real local programs for newcomers and job seekers (incentives, housing, childcare, schools), shown on your public welcome page.'
            },
            {
                key: 'incentives',
                label: 'Incentives',
                comingIn: null,
                group: 'Incentives',
                from: {
                    workspace: 'business',
                    tab: 'incentives'
                },
                does: 'Business incentives and costs, used in peer comparisons and pitches.'
            }
        ]
    },
    {
        key: 'reports',
        label: 'Reports',
        icon: 'BarChart3',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'reports',
        orgKind: 'workforce',
        does: 'Proof of results, for your board and funders.',
        tabs: [
            {
                key: 'board',
                label: 'Board report',
                comingIn: null,
                group: 'Board report',
                from: {
                    workspace: 'wfhub',
                    tab: 'board'
                },
                does: 'The one-page summary, plus campaign, employer and market reports, each as CSV.'
            },
            {
                key: 'outcomes',
                label: 'Outcomes report',
                comingIn: null,
                group: 'Board report',
                from: {
                    workspace: 'hub',
                    tab: 'report'
                },
                does: 'A printable report of layoff responses, seats, sign-ups and people who landed.'
            },
            {
                key: 'results',
                label: 'Job board results',
                comingIn: null,
                group: 'Job board results',
                from: {
                    workspace: 'hub',
                    tab: 'boardresults'
                },
                does: 'Views, applications and “filled” answers on your job board.'
            }
        ]
    },
    {
        key: 'settings',
        label: 'Settings',
        icon: 'Settings',
        release: 'V1',
        requiredRoles: SECTION_ROLES,
        homePath: 'settings',
        orgKind: 'workforce',
        does: 'Set up and run the account.',
        tabs: [
            {
                key: 'staff',
                label: 'Staff',
                comingIn: null,
                group: 'Staff',
                from: {
                    workspace: 'admin',
                    tab: 'users'
                },
                does: 'Invite and remove the people on your team.'
            },
            {
                key: 'people',
                label: 'People list',
                comingIn: null,
                group: 'People list',
                from: {
                    workspace: 'admin',
                    tab: 'roster'
                },
                does: 'Upload or connect the list of people you serve, and invite them.'
            },
            {
                key: 'public',
                label: 'Public pages',
                comingIn: null,
                group: 'Public pages and branding',
                from: {
                    workspace: 'wfhub',
                    tab: 'public'
                },
                does: 'Links to every public page you have.'
            },
            {
                key: 'page',
                label: 'Public page',
                comingIn: null,
                group: 'Public pages and branding',
                from: {
                    workspace: 'wfhub',
                    tab: 'publicpage'
                },
                does: 'Edit your public page.'
            },
            {
                key: 'branding',
                label: 'Branding',
                comingIn: null,
                group: 'Public pages and branding',
                from: {
                    workspace: 'wfhub',
                    tab: 'branding'
                },
                does: 'Your logo, colors and the picture on Home.'
            },
            {
                key: 'region',
                label: 'Your region',
                comingIn: null,
                group: 'Your region',
                from: {
                    workspace: 'hub',
                    tab: 'local'
                },
                does: 'A city and the miles around it. Local jobs rank first for your candidates, and hires there count as kept.'
            },
            {
                key: 'features',
                label: 'Features',
                comingIn: null,
                group: 'Features',
                from: {
                    workspace: 'admin',
                    tab: 'services'
                },
                does: 'Switch on the parts of NextChapter you use, and the cards people see on their own home page.'
            },
            {
                key: 'package',
                label: 'Your package',
                comingIn: null,
                group: 'Your package',
                from: {
                    workspace: 'wfhub',
                    tab: 'plan'
                },
                orgTypes: [
                    ...__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$regions$2f$program$2d$org$2d$types$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["REGIONAL_PROGRAM_ORG_TYPES"]
                ],
                does: 'What you bought, and what each package adds.'
            },
            {
                key: 'privacy',
                label: 'Privacy requests',
                comingIn: null,
                group: 'Privacy and exports',
                from: {
                    workspace: 'admin',
                    tab: 'privacy'
                },
                does: 'People’s requests to export, correct or delete their data.'
            },
            {
                key: 'activity',
                label: 'Activity log',
                comingIn: null,
                group: 'Privacy and exports',
                from: {
                    workspace: 'admin',
                    tab: 'activity'
                },
                does: 'Who did what in your account.'
            },
            {
                key: 'exports',
                label: 'Export your data',
                comingIn: null,
                group: 'Privacy and exports',
                from: {
                    workspace: 'admin',
                    tab: 'exports'
                },
                does: 'Every CSV you own, in one place.'
            }
        ]
    },
    {
        key: 'wfhub',
        label: 'Workforce Hub',
        icon: 'HandCoins',
        release: 'V1',
        // CAREER_SERVICES, EMPLOYER_RELATIONS and VIEWER:hub opened the funding and partner pages when they were Talent Hub tabs (moved
        // here 2026-11-18); the Workforce Hub's own pages stay with the roles they had.
        requiredRoles: [
            'INSTITUTION_ADMIN',
            'WORKFORCE_PARTNER',
            'CAREER_SERVICES',
            'EMPLOYER_RELATIONS',
            'VIEWER:wfhub',
            'VIEWER:hub'
        ],
        homePath: 'workforce-hub',
        orgKind: 'workforce',
        legacyFor: 'workforce',
        tabs: [
            // Home is the operator's dashboard (owner, 2026-11-18): what needs doing, layoffs, funding and trainings in progress, news.
            {
                key: 'home',
                label: 'Home',
                comingIn: null,
                group: 'Home'
            },
            // "Grants and funding" replaces the empty Funding page (owner, 2026-11-18): the page with the grants on it comes first.
            {
                key: 'opportunities',
                label: 'Grants and funding',
                comingIn: null,
                demoOnly: true,
                group: 'Funding'
            },
            // Moved from Talent Hub (owner, 2026-11-18): funding serves every hub, not only Talent Hub.
            {
                key: 'applications',
                label: 'Applications',
                comingIn: null,
                group: 'Funding'
            },
            {
                key: 'grantlist',
                label: 'Grants to apply for',
                comingIn: null,
                group: 'Funding'
            },
            {
                key: 'grants',
                label: 'Grant reporting',
                comingIn: null,
                demoOnly: true,
                group: 'Funding'
            },
            // Public pages (owner, 2026-11-18): the organization's public presence, its page and its branding, from Talent Hub and Admin.
            // The Admin pages keep their roles and locks through `from` (admins only; the public page and board report are paid features).
            {
                key: 'public',
                label: 'Public pages and previews',
                comingIn: null,
                group: 'Public pages'
            },
            {
                key: 'publicpage',
                label: 'Public page',
                comingIn: null,
                group: 'Public pages',
                from: {
                    workspace: 'admin',
                    tab: 'publicpage'
                }
            },
            {
                key: 'branding',
                label: 'Branding',
                comingIn: null,
                group: 'Public pages',
                from: {
                    workspace: 'admin',
                    tab: 'branding'
                }
            },
            // One Reports place (owner, 2026-12-21): board summary, state grant, campaign, market tracker and employer reports (screens-reports.tsx).
            {
                key: 'board',
                label: 'Reports',
                comingIn: null,
                group: 'Reports',
                from: {
                    workspace: 'admin',
                    tab: 'board'
                }
            },
            // Admins only (through `from`): WARN notices for the region as a download and as webhooks.
            {
                key: 'layoffdata',
                label: 'Layoff data feed',
                comingIn: null,
                group: 'Layoff data',
                from: {
                    workspace: 'admin',
                    tab: 'layoffdata'
                }
            },
            // The regional program's packages (owner, 2026-12-21): what was asked for, what is included, what Complete adds (src/lib/regions/plan-items.ts).
            // Listed last so Grants and funding stays second; it sits under Home in the rail.
            {
                key: 'plan',
                label: 'Your package',
                comingIn: null,
                group: 'Home',
                orgTypes: [
                    ...__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$regions$2f$program$2d$org$2d$types$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["REGIONAL_PROGRAM_ORG_TYPES"]
                ]
            }
        ]
    },
    {
        // A workforce customer's own work: the companies it serves, the people
        // it's helping, layoffs in its region, and how many it kept local.
        key: 'hub',
        label: 'Talent Hub',
        icon: 'MapPin',
        release: 'V1',
        requiredRoles: [
            'INSTITUTION_ADMIN',
            'WORKFORCE_PARTNER',
            'CAREER_SERVICES',
            'EMPLOYER_RELATIONS',
            'VIEWER:hub'
        ],
        homePath: 'hub',
        orgKind: 'workforce',
        legacyFor: 'workforce',
        tabs: [
            {
                key: 'home',
                label: 'Home',
                comingIn: null,
                group: 'Home'
            },
            // Everything that happened for the organization, live: layoffs, jobs to review, sign-ups, campaigns, funding (src/lib/notifications/org-notifications.ts).
            {
                key: 'happening',
                label: "What's happening",
                comingIn: null,
                group: 'Home'
            },
            // The first thing a new organization does: link the organizations it knows, each link an invitation to claim a free page.
            // Everyone the organization helps, by track, with the benefits matched to each person (src/lib/workforce/people-crm.ts).
            {
                key: 'participants',
                label: 'People',
                comingIn: null,
                group: 'People'
            },
            // Groups of people defined by a rule (industry, experience, function, time out of work), with anonymous counts and updates they see in Learn.
            {
                key: 'cohorts',
                label: 'Cohorts',
                comingIn: null,
                group: 'People'
            },
            // People moving to the region that partners and member employers flag; the organization matches and introduces them (owner, 2026-12-21).
            // Invite groups to the noexperienceneeded.ai challenge; completion, scores, learning gains, jobs and the DOL AI Literacy mapping.
            {
                key: 'nen',
                label: 'AI skills challenge',
                comingIn: null,
                group: 'People'
            },
            {
                key: 'relocators',
                label: 'Relocators',
                comingIn: null,
                group: 'People'
            },
            {
                key: 'pipeline',
                label: 'Pipeline',
                comingIn: null,
                demoOnly: true,
                group: 'People'
            },
            {
                key: 'attract',
                label: 'Attract',
                comingIn: null,
                demoOnly: true,
                group: 'People'
            },
            // The welcome page for people moving to the region (owner, 2026-12-21): incentives and resources by level, and intro requests.
            {
                key: 'newcomers',
                label: 'Newcomer welcome',
                comingIn: null,
                group: 'People'
            },
            {
                key: 'benefits',
                label: 'Benefits',
                comingIn: null,
                demoOnly: true,
                group: 'People'
            },
            {
                key: 'wioa',
                label: 'WIOA participants',
                comingIn: null,
                group: 'People',
                from: {
                    workspace: 'workforce',
                    tab: 'home'
                }
            },
            // WIOA intake before the first meeting, and a coach's view of a shared search (owner, 2026-12-07; demo screens).
            {
                key: 'intake',
                label: 'WIOA intake',
                comingIn: null,
                group: 'People',
                demoOnly: true,
                from: {
                    workspace: 'workforce',
                    tab: 'intake'
                }
            },
            {
                key: 'coach',
                label: 'Coach view',
                comingIn: null,
                group: 'People',
                demoOnly: true
            },
            {
                key: 'companies',
                label: 'Member companies',
                comingIn: null,
                group: 'Employers'
            },
            // Each member company's hiring plan, the member rate, sponsorships and the public member directory (owner, 2026-12-21).
            {
                key: 'plans',
                label: 'Employer plans',
                comingIn: null,
                group: 'Employers'
            },
            // The quarterly member value report each member employer gets in its employer email: who got it and the totals (owner, 2026-12-22).
            {
                key: 'membervalue',
                label: 'Member value report',
                comingIn: null,
                group: 'Employers'
            },
            {
                key: 'clients',
                label: 'Corporate clients',
                comingIn: null,
                group: 'Employers',
                from: {
                    workspace: 'execed',
                    tab: 'clients'
                }
            },
            {
                key: 'upskill',
                label: 'Upskilling',
                comingIn: null,
                demoOnly: true,
                group: 'Employers'
            },
            {
                key: 'skills',
                label: 'Future skills',
                comingIn: null,
                demoOnly: true,
                group: 'Employers'
            },
            {
                key: 'rapid',
                label: 'Rapid response',
                comingIn: null,
                demoOnly: true,
                group: 'Employers'
            },
            {
                key: 'responses',
                label: 'Rapid response',
                comingIn: null,
                group: 'Employers',
                from: {
                    workspace: 'workforce',
                    tab: 'rapid'
                }
            },
            // Layoff seats come after the rapid-response plan.
            {
                key: 'layoffs',
                label: 'Layoff seats',
                comingIn: null,
                group: 'Employers'
            },
            {
                key: 'regionjobs',
                label: 'Jobs in your region',
                comingIn: null,
                group: 'Jobs'
            },
            {
                key: 'groupjobs',
                label: 'Jobs for your group',
                comingIn: null,
                group: 'Jobs'
            },
            {
                key: 'employerjobs',
                label: 'Employer jobs',
                comingIn: null,
                group: 'Jobs'
            },
            // The region board's owner tools (owner, 2026-12-21; src/lib/regions/board-owner.ts): which employers the board shows and the jobs
            // it pins, what the jobs posted through it did (views, applications, filled), and the monthly newsletter block with social drafts.
            {
                key: 'boardcuration',
                label: 'Board curation',
                comingIn: null,
                group: 'Jobs'
            },
            {
                key: 'boardresults',
                label: 'Board results',
                comingIn: null,
                group: 'Jobs'
            },
            {
                key: 'boardnews',
                label: 'Newsletter and posts',
                comingIn: null,
                group: 'Jobs'
            },
            {
                key: 'region',
                label: 'Local market',
                comingIn: null,
                group: 'Market'
            },
            // Open and new white-collar jobs by month for the organization's region board, with top employers, role families and a county map.
            {
                key: 'hiring',
                label: 'Hiring trends',
                comingIn: null,
                group: 'Market'
            },
            {
                key: 'jobs',
                label: 'Jobs and skills',
                comingIn: null,
                demoOnly: true,
                group: 'Market'
            },
            {
                key: 'skillsgap',
                label: 'Skills gaps',
                comingIn: null,
                group: 'Market'
            },
            {
                key: 'talent',
                label: 'Talent snapshot',
                comingIn: null,
                group: 'Market'
            },
            // The metro against metros like it, with who controls each figure, peer alerts and related grants (owner, 2026-12-10).
            {
                key: 'compare',
                label: 'Compare with peers',
                comingIn: null,
                group: 'Market'
            },
            // Layoffs nationwide in the industries the organization tracks, the region's jobs they fit, and a kit per layoff (owner, 2026-12-21).
            {
                key: 'industries',
                label: 'Industry layoffs',
                comingIn: null,
                group: 'Market'
            },
            // How much of the region's white-collar work AI already touches, AI-skill openings and pay (owner, 2026-12-21).
            {
                key: 'aiwork',
                label: 'AI and your workforce',
                comingIn: null,
                group: 'Market'
            },
            {
                key: 'report',
                label: 'Outcomes report',
                comingIn: null,
                group: 'Reports'
            },
            {
                key: 'local',
                label: 'Kept in region',
                comingIn: null,
                group: 'Reports'
            }
        ]
    },
    {
        // A workforce customer's business side (owner, 2026-11-17), next to Talent Hub: companies that could move or expand here,
        // a pitch built from the region's own data, and the employers and small businesses already here.
        key: 'business',
        label: 'Business Hub',
        icon: 'Building2',
        release: 'V1',
        requiredRoles: [
            'INSTITUTION_ADMIN',
            'WORKFORCE_PARTNER',
            'EMPLOYER_RELATIONS',
            'VIEWER:business'
        ],
        homePath: 'business',
        orgKind: 'workforce',
        legacyFor: 'workforce',
        tabs: [
            {
                key: 'home',
                label: 'Overview',
                comingIn: null
            },
            {
                key: 'leads',
                label: 'Expansion leads',
                comingIn: null
            },
            {
                key: 'pitch',
                label: 'Pitch builder',
                comingIn: null
            },
            {
                key: 'incentives',
                label: 'Incentives and costs',
                comingIn: null
            },
            {
                key: 'employers',
                label: 'Big employers',
                comingIn: null
            },
            {
                key: 'small',
                label: 'Startups and small business',
                comingIn: null
            }
        ]
    },
    {
        // The organizations the region works with (owner, 2026-11-18), shared by every hub: who you work with, who asked to join, what
        // each partner sees, and the feed partners share. Staff only; what a partner organization's own people see is "Your partnership".
        key: 'partnerhub',
        label: 'Partner Hub',
        icon: 'Users',
        release: 'V1',
        requiredRoles: [
            'INSTITUTION_ADMIN',
            'WORKFORCE_PARTNER',
            'CAREER_SERVICES',
            'EMPLOYER_RELATIONS',
            'VIEWER:hub',
            'VIEWER:wfhub',
            'VIEWER:partnerhub'
        ],
        homePath: 'partner-hub',
        orgKind: 'workforce',
        legacyFor: 'workforce',
        tabs: [
            {
                key: 'partners',
                label: 'Partners',
                comingIn: null,
                requiredRoles: WFHUB_OWN
            },
            // Groups of partners (a council, a funders table) with members and updates; partners read them under Your partnership.
            {
                key: 'groups',
                label: 'Groups',
                comingIn: null,
                requiredRoles: WFHUB_OWN
            },
            // Referrals to partners: a need handed to a partner, who answers in Your partnership. About a need, never a named person.
            {
                key: 'referrals',
                label: 'Referrals',
                comingIn: null,
                requiredRoles: WFHUB_OWN
            },
            {
                key: 'network',
                label: 'Your network',
                comingIn: null
            },
            {
                key: 'ecosystem',
                label: 'Ecosystem',
                comingIn: null
            },
            {
                key: 'views',
                label: 'Partner views',
                comingIn: null
            },
            {
                key: 'system',
                label: 'Board and job centers',
                comingIn: null,
                demoOnly: true
            },
            {
                key: 'related',
                label: 'Related organizations',
                comingIn: null,
                from: {
                    workspace: 'admin',
                    tab: 'related'
                }
            },
            {
                key: 'feed',
                label: 'Feed',
                comingIn: null,
                requiredRoles: WFHUB_OWN
            }
        ]
    },
    {
        // The region's training (owner, 2026-11-18): universities, third-party providers and what Louisville offers itself (including
        // courses NextChapter builds for it), curated here and assigned to people by industry, experience and function.
        key: 'education',
        label: 'Education Hub',
        icon: 'GraduationCap',
        release: 'V1',
        // EMPLOYER_RELATIONS and VIEWER:hub opened the training partners when they were Talent Hub tabs (moved here 2026-11-18).
        requiredRoles: [
            'INSTITUTION_ADMIN',
            'WORKFORCE_PARTNER',
            'CAREER_SERVICES',
            'EMPLOYER_RELATIONS',
            'VIEWER:education',
            'VIEWER:hub'
        ],
        homePath: 'education',
        orgKind: 'workforce',
        legacyFor: 'workforce',
        tabs: [
            {
                key: 'catalog',
                label: 'Catalog',
                comingIn: null
            },
            {
                key: 'assign',
                label: 'Assign',
                comingIn: null
            },
            {
                key: 'gaps',
                label: 'Gaps and coverage',
                comingIn: null
            },
            // The training partners (owner, 2026-11-18, moved from Talent Hub > Partners): colleges and providers, their programs and who is enrolled.
            {
                key: 'learning',
                label: 'Colleges and partners',
                comingIn: null,
                demoOnly: true
            },
            {
                key: 'programs',
                label: 'Programs',
                comingIn: null,
                from: {
                    workspace: 'execed',
                    tab: 'home'
                }
            },
            {
                key: 'enrollments',
                label: 'Enrollments',
                comingIn: null,
                from: {
                    workspace: 'execed',
                    tab: 'enrollments'
                }
            },
            {
                key: 'etpl',
                label: 'Eligible training list',
                comingIn: null,
                from: {
                    workspace: 'workforce',
                    tab: 'etpl'
                }
            }
        ]
    },
    {
        key: 'admin',
        label: 'Admin',
        icon: 'Settings',
        release: 'V1',
        requiredRoles: [
            'INSTITUTION_ADMIN'
        ],
        homePath: 'admin',
        // A workforce organization's Admin pages are in Settings (and Home › Setup checklist); a college keeps Admin.
        legacyFor: 'workforce',
        tabs: [
            {
                key: 'home',
                label: 'Overview',
                comingIn: null
            },
            {
                key: 'services',
                label: 'Services',
                comingIn: null,
                institutionOnly: true
            },
            {
                key: 'users',
                label: 'Staff',
                comingIn: null
            },
            {
                key: 'activity',
                label: 'Activity',
                comingIn: null,
                institutionOnly: true,
                pitchHidden: true
            },
            {
                key: 'branding',
                label: 'Branding',
                comingIn: null,
                orgKind: 'college',
                institutionOnly: true
            },
            {
                key: 'grants',
                label: 'Grants',
                comingIn: null,
                orgKind: 'college',
                hideWhenWorkspace: 'development'
            },
            {
                key: 'related',
                label: 'Related organizations',
                comingIn: null,
                orgKind: 'college',
                institutionOnly: true
            },
            {
                key: 'connections',
                label: 'Connected organizations',
                comingIn: null,
                institutionOnly: true,
                pitchHidden: true
            },
            {
                key: 'publicpage',
                label: 'Public page',
                comingIn: null,
                orgKind: 'college',
                institutionOnly: true
            },
            {
                key: 'units',
                label: 'Schools and departments',
                comingIn: null,
                orgKind: 'college',
                institutionOnly: true
            },
            {
                key: 'roster',
                label: 'Roster',
                comingIn: null
            },
            {
                key: 'impact',
                label: 'Impact by office',
                comingIn: null,
                orgKind: 'college'
            },
            {
                key: 'board',
                label: 'Board report',
                comingIn: null,
                orgKind: 'college',
                institutionOnly: true
            },
            {
                key: 'privacy',
                label: 'Privacy requests',
                comingIn: null,
                institutionOnly: true
            },
            // Everything the organization owns as CSV, in one place (src/components/higher-ed/screens-exports.tsx).
            {
                key: 'exports',
                label: 'Export your data',
                comingIn: null,
                institutionOnly: true
            },
            // WARN notices for the organization's region: CSV/JSON download and webhooks (src/lib/warn/region-export.ts, webhooks.ts).
            {
                key: 'layoffdata',
                label: 'Layoff data feed',
                comingIn: null,
                orgKind: 'college',
                institutionOnly: true
            }
        ]
    },
    {
        // The local workforce board's view of WIOA-funded training (spec §13):
        // participants, completions and placements. Read-only for the board's
        // staff; shows how to switch it on until Admin turns WIOA on.
        key: 'workforce',
        label: 'Workforce board',
        icon: 'Landmark',
        release: 'V1',
        requiredRoles: [
            'WORKFORCE_PARTNER',
            'INSTITUTION_ADMIN',
            'EXEC_ED'
        ],
        homePath: 'workforce',
        minTier: 'INSTITUTION',
        feature: 'wioa',
        tabs: [
            {
                key: 'home',
                label: 'WIOA participants',
                comingIn: null
            },
            {
                key: 'rapid',
                label: 'Rapid response',
                comingIn: null
            },
            {
                key: 'etpl',
                label: 'Eligible-provider listing',
                comingIn: null
            },
            {
                key: 'intake',
                label: 'WIOA intake',
                comingIn: null,
                demoOnly: true
            }
        ]
    },
    {
        // A person at a confirmed ecosystem partner (a college, training provider, employer or community group the organization
        // confirmed in Partners > Ecosystem). Its own key, not 'partner': /i/<slug>/partner/<token> is the public claim page. They see their own partner's page and what the organization shared with it, nothing else.
        key: 'partnerview',
        label: 'Partner',
        // What someone at a partner organization sees (owner, 2026-11-18: renamed so "Partner Hub" names the staff section).
        workforceLabel: 'Your partnership',
        icon: 'Landmark',
        release: 'V1',
        requiredRoles: [
            'PARTNER'
        ],
        homePath: 'partnerview',
        orgKind: 'workforce',
        tabs: [
            {
                key: 'overview',
                label: 'Your partnership',
                comingIn: null
            },
            {
                key: 'shared',
                label: 'Shared with you',
                comingIn: null
            },
            {
                key: 'groups',
                label: 'Groups',
                comingIn: null
            },
            {
                key: 'referrals',
                label: 'Referrals',
                comingIn: null
            },
            {
                key: 'feed',
                label: 'Feed',
                comingIn: null
            }
        ]
    }
];
const V1_WORKSPACE_KEYS = WORKSPACES.filter((w)=>w.release === 'V1').map((w)=>w.key);
function getWorkspace(key) {
    return WORKSPACES.find((w)=>w.key === key);
}
function getWorkspaceByPath(segment) {
    return WORKSPACES.find((w)=>w.homePath === segment) ?? getWorkspace(segment);
}
function holdsAny(tokens, required) {
    return required.some((r)=>tokens.has(r));
}
const TIER_RANK = {
    CAREER: 0,
    ADVANCEMENT: 1,
    INSTITUTION: 2
};
function tierIncludes(tier, ws) {
    return !ws.minTier || TIER_RANK[tier] >= TIER_RANK[ws.minTier];
}
const TIER_LABELS = {
    CAREER: 'Career',
    ADVANCEMENT: 'Advancement',
    INSTITUTION: 'Institution'
};
const RENAMABLE_OFFICES = [
    'alumni',
    'development',
    'career',
    'ventures',
    'teaching',
    'execed',
    'academic',
    'workforce'
];
const OFFICE_NAME_MAX = 60;
function officeNamesOf(enabledFeatures) {
    const raw = enabledFeatures?.officeNames;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const k of RENAMABLE_OFFICES){
        const v = raw[k];
        if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, OFFICE_NAME_MAX);
    }
    return out;
}
const officeLabel = (w, kind, names)=>names[w.key] ?? labelFor(w, kind);
function workspaceFeaturesOf(enabledFeatures) {
    return {
        wioa: enabledFeatures?.wioa === true
    };
}
const featureOn = (w, features)=>!w.feature || features[w.feature] === true;
const kindOn = (w, kind)=>!w.orgKind || w.orgKind === kind;
// The V1 workspaces these tokens open on this license tier, in rail order.
// No tier = ignore tiers (tests, config checks). Feature-gated workspaces
// (the Workforce board) need the college to have switched them on.
// "Your partnership" is what a partner organization's own people see. Staff never get it in their rail (it was an empty page in every
// demo's "Everything" view): it opens only for someone who holds the partner role and no staff role. "Preview as: Partner" still shows it.
const partnerViewOnly = (w, tokens)=>w.key !== 'partnerview' || !tokens.has('INSTITUTION_ADMIN');
function workspacesFor(tokens, tier, features = {}, kind = 'college') {
    return WORKSPACES.filter((w)=>w.release === 'V1' && kindOn(w, kind) && featureOn(w, features) && holdsAny(tokens, w.requiredRoles) && partnerViewOnly(w, tokens) && (!tier || tierIncludes(tier, w))).map((w)=>w.key);
}
function lockedWorkspacesFor(tokens, tier, features = {}, kind = 'college') {
    return WORKSPACES.filter((w)=>w.release === 'V1' && kindOn(w, kind) && featureOn(w, features) && holdsAny(tokens, w.requiredRoles) && !tierIncludes(tier, w));
}
function isReadOnlyIn(tokens, key) {
    const ws = getWorkspace(key);
    if (!ws) return true;
    const full = ws.requiredRoles.filter((r)=>!r.startsWith('VIEWER:'));
    return !holdsAny(tokens, full) && tokens.has(`VIEWER:${key}`);
}
function tabsFor(tokens, key, modules, kind = 'college') {
    const ws = getWorkspace(key);
    if (!ws) return [];
    return ws.tabs.filter((t)=>(!t.orgKind || t.orgKind === kind) && (!t.requiredRoles || holdsAny(tokens, t.requiredRoles)) && (!modules || !t.modules || t.modules.some((m)=>modules[m] !== false)));
}
const ALL_TOKENS = new Set([
    'INSTITUTION_ADMIN',
    'ALUMNI_RELATIONS',
    'DEVELOPMENT',
    'CAREER_SERVICES',
    'EMPLOYER_RELATIONS',
    'COACH',
    'FACULTY',
    'EXEC_ED',
    'WORKFORCE_PARTNER',
    'MEMBER',
    'EMPLOYER',
    'PARTNER'
]);
const DEMO_PERSONAS = [
    {
        key: 'all',
        label: 'Everything (nc_admin)',
        tokens: [
            ...ALL_TOKENS
        ]
    },
    {
        key: 'INSTITUTION_ADMIN',
        label: 'Institution admin',
        tokens: [
            'INSTITUTION_ADMIN'
        ]
    },
    {
        key: 'ALUMNI_RELATIONS',
        label: 'Alumni Relations',
        tokens: [
            'ALUMNI_RELATIONS'
        ]
    },
    {
        key: 'DEVELOPMENT',
        label: 'Development',
        tokens: [
            'DEVELOPMENT'
        ]
    },
    {
        key: 'CAREER_SERVICES',
        label: 'Career Services',
        tokens: [
            'CAREER_SERVICES'
        ]
    },
    {
        key: 'EMPLOYER_RELATIONS',
        label: 'Employer Relations',
        tokens: [
            'EMPLOYER_RELATIONS'
        ]
    },
    {
        key: 'COACH',
        label: 'Coach',
        tokens: [
            'COACH'
        ]
    },
    {
        key: 'FACULTY',
        label: 'Faculty',
        tokens: [
            'FACULTY'
        ]
    },
    {
        key: 'EXEC_ED',
        label: 'Exec Ed staff',
        tokens: [
            'EXEC_ED'
        ]
    },
    {
        key: 'WORKFORCE_PARTNER',
        label: 'Workforce board',
        tokens: [
            'WORKFORCE_PARTNER'
        ]
    },
    {
        key: 'MEMBER',
        label: 'Alum (candidate)',
        tokens: [
            'MEMBER'
        ]
    },
    {
        key: 'EMPLOYER',
        label: 'Employer',
        tokens: [
            'EMPLOYER'
        ]
    },
    // Workforce only: one person at a member company, by the part of its view they work in.
    {
        key: 'EMPLOYER:hiring',
        label: 'Employer: hiring',
        tokens: [
            'EMPLOYER:hiring'
        ]
    },
    {
        key: 'EMPLOYER:outplacement',
        label: 'Employer: outplacement',
        tokens: [
            'EMPLOYER:outplacement'
        ]
    },
    {
        key: 'EMPLOYER:learning',
        label: 'Employer: learning and development',
        tokens: [
            'EMPLOYER:learning'
        ]
    },
    {
        key: 'EMPLOYER:grants',
        label: 'Employer: grants and RFPs',
        tokens: [
            'EMPLOYER:grants'
        ]
    },
    {
        key: 'EMPLOYER:workforce',
        label: 'Employer: workforce development partnerships',
        tokens: [
            'EMPLOYER:workforce'
        ]
    },
    {
        key: 'EMPLOYER:colleges',
        label: 'Employer: college partnerships',
        tokens: [
            'EMPLOYER:colleges'
        ]
    },
    // Workforce only: a person at a confirmed ecosystem partner (a college, provider or group).
    {
        key: 'PARTNER',
        label: 'Partner',
        tokens: [
            'PARTNER'
        ]
    }
];
const WORKFORCE_STAFF_ROLES = [
    'INSTITUTION_ADMIN',
    'WORKFORCE_PARTNER',
    'EMPLOYER_RELATIONS',
    'CAREER_SERVICES',
    'VIEWER'
];
const WORKFORCE_ROLE_LABELS = {
    INSTITUTION_ADMIN: 'Director (admin)',
    WORKFORCE_PARTNER: 'Program team',
    EMPLOYER_RELATIONS: 'Business services',
    CAREER_SERVICES: 'Career center'
};
const staffRoleLabel = (role, kind)=>(kind === 'workforce' ? WORKFORCE_ROLE_LABELS[role] : undefined) ?? STAFF_ROLE_LABELS[role];
// The personas that open at least one workspace for this kind of org, with
// workforce wording (a member there is a participant, not an alum). `group`
// splits staff roles from the outside views (the people and companies served).
// A college role's office, so "Preview as" reads in the college's own office names (Washington & Jefferson's
// "Office of Development", not "Development").
const ROLE_OFFICE = {
    ALUMNI_RELATIONS: 'alumni',
    DEVELOPMENT: 'development',
    CAREER_SERVICES: 'career',
    EXEC_ED: 'execed',
    WORKFORCE_PARTNER: 'workforce'
};
function demoPersonasFor(kind, tier, features = {
    wioa: true
}, names = {}) {
    const workforceKeys = [
        'all',
        ...WORKFORCE_STAFF_ROLES,
        'MEMBER',
        'EMPLOYER',
        'EMPLOYER:hiring',
        'EMPLOYER:outplacement',
        'EMPLOYER:learning',
        'EMPLOYER:grants',
        'EMPLOYER:workforce',
        'EMPLOYER:colleges',
        'PARTNER'
    ];
    const wf = kind === 'workforce' ? {
        ...features,
        wioa: true
    } : features;
    return DEMO_PERSONAS.filter((p)=>(kind === 'workforce' ? workforceKeys.includes(p.key) : !p.key.startsWith('EMPLOYER:') && (p.key !== 'WORKFORCE_PARTNER' || features.wioa)) && workspacesFor(new Set(p.tokens), tier, wf, kind).length > 0).map((p)=>({
            key: p.key,
            group: p.key === 'all' ? 'all' : p.key === 'MEMBER' || p.key === 'PARTNER' || p.key.startsWith('EMPLOYER') ? 'outside' : 'staff',
            label: kind === 'workforce' ? ({
                all: 'Everything (all roles)',
                MEMBER: 'Participant (job seeker)',
                EMPLOYER: 'Member company: whole company',
                'EMPLOYER:hiring': 'Member company: hiring',
                'EMPLOYER:outplacement': 'Member company: outplacement',
                'EMPLOYER:learning': 'Member company: learning and development',
                'EMPLOYER:grants': 'Member company: grants and RFPs',
                'EMPLOYER:workforce': 'Member company: workforce development',
                'EMPLOYER:colleges': 'Member company: college partnerships',
                PARTNER: 'Partner organization (a confirmed partner)'
            })[p.key] ?? staffRoleLabel(p.key, kind) : p.key === 'all' ? 'Everything (all roles)' : ROLE_OFFICE[p.key] && names[ROLE_OFFICE[p.key]] || p.label
        }));
}
function demoPersonaTokens(key) {
    const persona = DEMO_PERSONAS.find((p)=>p.key === key) ?? DEMO_PERSONAS[0];
    return new Set(persona.tokens);
}
const STAFF_ROLE_LABELS = {
    INSTITUTION_ADMIN: 'Institution admin',
    ALUMNI_RELATIONS: 'Alumni Relations',
    DEVELOPMENT: 'Development',
    CAREER_SERVICES: 'Career Services',
    EMPLOYER_RELATIONS: 'Employer Relations',
    COACH: 'Coach',
    FACULTY: 'Faculty',
    EXEC_ED: 'Exec Ed',
    ACADEMIC_AFFAIRS: 'Academic Affairs',
    ENTREPRENEURSHIP: 'Entrepreneurship center',
    WORKFORCE_PARTNER: 'Workforce board partner',
    VIEWER: 'Viewer'
};
function brandingEditPath(ctx) {
    if (!ctx.workspaces.includes('admin') || ctx.mode === 'demo-guest') return null;
    // A workforce organization's Branding is in the Workforce Hub (owner, 2026-11-18).
    return `${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/${orgKindOf(ctx.institution.orgType) === 'workforce' ? 'settings' : 'admin'}/branding`;
}
const SAME_SCREEN_HOME = {
    'alumni:jobs': {
        workspace: 'career',
        tab: 'jobs'
    },
    'career:region': {
        workspace: 'alumni',
        tab: 'region'
    },
    'career:circles': {
        workspace: 'alumni',
        tab: 'connect'
    },
    'career:bridge': {
        workspace: 'execed',
        tab: 'bridge'
    }
};
const MOVED_TABS = {
    hub: {
        applications: {
            workspace: 'wfhub',
            tab: 'applications'
        },
        grantlist: {
            workspace: 'wfhub',
            tab: 'grantlist'
        },
        funding: {
            workspace: 'wfhub',
            tab: 'opportunities'
        },
        grants: {
            workspace: 'wfhub',
            tab: 'grants'
        },
        public: {
            workspace: 'wfhub',
            tab: 'public'
        },
        ecosystem: {
            workspace: 'partnerhub',
            tab: 'ecosystem'
        },
        views: {
            workspace: 'partnerhub',
            tab: 'views'
        },
        system: {
            workspace: 'partnerhub',
            tab: 'system'
        },
        network: {
            workspace: 'partnerhub',
            tab: 'network'
        },
        learning: {
            workspace: 'education',
            tab: 'learning'
        },
        programs: {
            workspace: 'education',
            tab: 'programs'
        },
        enrollments: {
            workspace: 'education',
            tab: 'enrollments'
        },
        etpl: {
            workspace: 'education',
            tab: 'etpl'
        }
    },
    wfhub: {
        partners: {
            workspace: 'partnerhub',
            tab: 'partners'
        },
        ecosystem: {
            workspace: 'partnerhub',
            tab: 'ecosystem'
        },
        views: {
            workspace: 'partnerhub',
            tab: 'views'
        },
        system: {
            workspace: 'partnerhub',
            tab: 'system'
        },
        feed: {
            workspace: 'partnerhub',
            tab: 'feed'
        },
        groups: {
            workspace: 'partnerhub',
            tab: 'groups'
        }
    },
    admin: {
        branding: {
            workspace: 'wfhub',
            tab: 'branding',
            orgKind: 'workforce'
        },
        publicpage: {
            workspace: 'wfhub',
            tab: 'publicpage',
            orgKind: 'workforce'
        },
        board: {
            workspace: 'wfhub',
            tab: 'board',
            orgKind: 'workforce'
        },
        layoffdata: {
            workspace: 'wfhub',
            tab: 'layoffdata',
            orgKind: 'workforce'
        },
        related: {
            workspace: 'partnerhub',
            tab: 'related',
            orgKind: 'workforce'
        }
    }
};
const WORKFORCE_SECTIONS = [
    'orghome',
    'talent',
    'jobs',
    'employers',
    'partners',
    'market',
    'region',
    'reports',
    'settings'
];
const isWorkforceSection = (k)=>WORKFORCE_SECTIONS.includes(k);
const findTab = (ws, key)=>getWorkspace(ws)?.tabs.find((t)=>t.key === key);
function sourceChain(t) {
    const out = [];
    let from = t.from;
    while(from && out.length < 4){
        const tab = findTab(from.workspace, from.tab);
        if (!tab) break;
        out.push({
            workspace: from.workspace,
            tab
        });
        from = tab.from;
    }
    return out;
}
function tabVisible(t, o, depth = 0) {
    // A source tab's orgKind is about its own workspace's tab row (Admin › Public page is a college's Admin tab, and a workforce
    // organization's Workforce Hub shows it): only the tab being shown is checked for it.
    if (depth === 0 && t.orgKind && t.orgKind !== o.kind) return false;
    if (t.requiredRoles && !holdsAny(o.tokens, t.requiredRoles)) return false;
    if (o.modules && t.modules && !t.modules.some((m)=>o.modules[m] !== false)) return false;
    if (t.demoOnly && !o.isDemo) return false;
    if (!tabForOrgType(t, o.orgType)) return false;
    if (t.pitchHidden && o.isDemo && o.kind === 'college') return false;
    if (t.hideWhenWorkspace && o.workspaces.includes(t.hideWhenWorkspace)) return false;
    if (t.institutionOnly && o.inUnit) return false;
    if (t.feature && o.features && !o.features[t.feature]) return false;
    if (t.from) {
        if (!o.workspaces.includes(t.from.workspace)) return false;
        const src = findTab(t.from.workspace, t.from.tab);
        if (src && depth < 4 && !tabVisible(src, o, depth + 1)) return false;
    }
    return true;
}
// The section a cut or merged page's old address goes to (owner, 2026-12-22). Demo-only pages with made-up numbers go to the real
// page that does the same job.
const SECTION_EXTRAS = {
    // Where the region is set (Kept in region held it; Retention is a switch, so Settings › Your region is the setting's home).
    'hub:local': {
        workspace: 'settings',
        tab: 'region'
    },
    'hub:pipeline': {
        workspace: 'talent',
        tab: 'candidates'
    },
    'hub:attract': {
        workspace: 'talent',
        tab: 'campaigns'
    },
    'hub:jobs': {
        workspace: 'jobs',
        tab: 'all'
    },
    'hub:upskill': {
        workspace: 'talent',
        tab: 'skills'
    },
    'hub:skills': {
        workspace: 'talent',
        tab: 'skills'
    },
    'hub:rapid': {
        workspace: 'employers',
        tab: 'layoffs'
    },
    'wfhub:home': {
        workspace: 'orghome',
        tab: 'needs'
    },
    // Talent › Campaigns shows the campaign part of the reports; the reports themselves (and links with ?r=…) stay in Reports.
    'wfhub:board': {
        workspace: 'reports',
        tab: 'board'
    },
    'wfhub:opportunities': {
        workspace: 'region',
        tab: 'grants'
    },
    'wfhub:grants': {
        workspace: 'region',
        tab: 'grants'
    },
    'partnerhub:partners': {
        workspace: 'partners',
        tab: 'universities'
    },
    'partnerhub:system': {
        workspace: 'partners',
        tab: 'workforce'
    },
    'partnerhub:feed': {
        workspace: 'orghome',
        tab: 'activity'
    },
    'education:learning': {
        workspace: 'partners',
        tab: 'universities'
    },
    'business:home': {
        workspace: 'employers',
        tab: 'hiring'
    },
    'business:small': {
        workspace: 'region',
        tab: 'benefits'
    }
};
const SECTION_FALLBACK = {
    hub: 'orghome',
    wfhub: 'orghome',
    partnerhub: 'partners',
    business: 'employers',
    education: 'talent',
    admin: 'settings'
};
function sectionHomeOf(workspace, tab) {
    const ws = getWorkspace(workspace);
    let w = workspace;
    let k = tab ?? ws?.tabs[0]?.key ?? '';
    const moved = MOVED_TABS[w]?.[k];
    if (moved && (!moved.orgKind || moved.orgKind === 'workforce')) {
        w = moved.workspace;
        k = moved.tab;
    }
    const extra = SECTION_EXTRAS[`${w}:${k}`];
    if (extra) return extra;
    for (const s of WORKFORCE_SECTIONS){
        const hit = getWorkspace(s).tabs.find((t)=>t.from?.workspace === w && t.from.tab === k);
        if (hit) return {
            workspace: s,
            tab: hit.key
        };
    }
    return {
        workspace: SECTION_FALLBACK[w] ?? 'orghome',
        tab: null
    };
}
function regionSectionLabel(regionName) {
    const short = (regionName ?? '').split(/[,(–-]/)[0].replace(/\s+(metro(politan)?( area)?|region|area|county)$/i, '').trim();
    return short && short.length <= 24 ? short : 'Our region';
}
}),
"[project]/src/lib/home-ab.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "HOME_AB_COOKIE",
    ()=>HOME_AB_COOKIE,
    "HOME_AB_MAX_AGE_SECONDS",
    ()=>HOME_AB_MAX_AGE_SECONDS,
    "HOME_AB_STAMP_PREFIX",
    ()=>HOME_AB_STAMP_PREFIX,
    "HOME_AB_VARIANT_PATH",
    ()=>HOME_AB_VARIANT_PATH,
    "decideHomeVariant",
    ()=>decideHomeVariant,
    "homeAbOn",
    ()=>homeAbOn,
    "homeAbStamp",
    ()=>homeAbStamp,
    "isHomePath",
    ()=>isHomePath,
    "readHomeVariant",
    ()=>readHomeVariant,
    "visitorsPerArm",
    ()=>visitorsPerArm
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$user$2d$agent$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/http/user-agent.ts [middleware] (ecmascript)");
;
const HOME_AB_COOKIE = 'nc_ab_home';
const HOME_AB_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const HOME_AB_VARIANT_PATH = '/ab/home-b';
const HOME_AB_STAMP_PREFIX = 'ab:home:';
const homeAbOn = (value = process.env.HOME_AB)=>(value ?? '').trim().toLowerCase() !== 'off';
function readHomeVariant(raw) {
    return raw === 'a' || raw === 'b' ? raw : null;
}
function decideHomeVariant(input) {
    const { cookie, userAgent, enabled = homeAbOn(), hasSession = false, random = Math.random } = input;
    if (!enabled || hasSession || (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$user$2d$agent$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["classifyUserAgent"])(userAgent) !== 'human') return {
        variant: 'a',
        assign: false
    };
    const existing = readHomeVariant(cookie);
    if (existing) return {
        variant: existing,
        assign: false
    };
    return {
        variant: random() < 0.5 ? 'a' : 'b',
        assign: true
    };
}
function homeAbStamp(cookie, enabled = homeAbOn()) {
    const v = readHomeVariant(cookie);
    return enabled && v ? `${HOME_AB_STAMP_PREFIX}${v}` : null;
}
const isHomePath = (path)=>!!path && path.split('?')[0] === '/';
function visitorsPerArm(p0, lift = 1) {
    const p1 = Math.min(0.99, p0 * (1 + lift));
    const delta = p1 - p0;
    if (!(p0 > 0) || !(delta > 0)) return Infinity;
    return Math.ceil(7.85 * (p0 * (1 - p0) + p1 * (1 - p1)) / (delta * delta));
}
}),
"[project]/src/lib/http/ai-crawlers.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Named AI crawlers and assistant fetchers. Matched by user-agent substring (case-insensitive). Only these are logged
// by the proxy, so the table stays small. SEARCH and USER_FETCH are the ones that put a page in front of a person.
__turbopack_context__.s([
    "AI_CRAWLERS",
    ()=>AI_CRAWLERS,
    "AI_CRAWLER_RETENTION_DAYS",
    ()=>AI_CRAWLER_RETENTION_DAYS,
    "AI_CRAWLER_SAMPLE",
    ()=>AI_CRAWLER_SAMPLE,
    "crawlerPathKey",
    ()=>crawlerPathKey,
    "crawlerSampleWeight",
    ()=>crawlerSampleWeight,
    "matchAiCrawler",
    ()=>matchAiCrawler
]);
const AI_CRAWLERS = [
    {
        bot: 'GPTBot',
        vendor: 'OpenAI',
        purpose: 'TRAINING',
        match: 'gptbot'
    },
    {
        bot: 'OAI-SearchBot',
        vendor: 'OpenAI',
        purpose: 'SEARCH',
        match: 'oai-searchbot'
    },
    {
        bot: 'ChatGPT-User',
        vendor: 'OpenAI',
        purpose: 'USER_FETCH',
        match: 'chatgpt-user'
    },
    {
        bot: 'ClaudeBot',
        vendor: 'Anthropic',
        purpose: 'TRAINING',
        match: 'claudebot'
    },
    {
        bot: 'Claude-SearchBot',
        vendor: 'Anthropic',
        purpose: 'SEARCH',
        match: 'claude-searchbot'
    },
    {
        bot: 'Claude-User',
        vendor: 'Anthropic',
        purpose: 'USER_FETCH',
        match: 'claude-user'
    },
    {
        bot: 'anthropic-ai',
        vendor: 'Anthropic',
        purpose: 'TRAINING',
        match: 'anthropic-ai'
    },
    {
        bot: 'PerplexityBot',
        vendor: 'Perplexity',
        purpose: 'SEARCH',
        match: 'perplexitybot'
    },
    {
        bot: 'Perplexity-User',
        vendor: 'Perplexity',
        purpose: 'USER_FETCH',
        match: 'perplexity-user'
    },
    {
        bot: 'Google-Extended',
        vendor: 'Google',
        purpose: 'TRAINING',
        match: 'google-extended'
    },
    {
        bot: 'Google-NotebookLM',
        vendor: 'Google',
        purpose: 'USER_FETCH',
        match: 'google-notebooklm'
    },
    {
        bot: 'meta-externalagent',
        vendor: 'Meta',
        purpose: 'TRAINING',
        match: 'meta-externalagent'
    },
    {
        bot: 'meta-externalfetcher',
        vendor: 'Meta',
        purpose: 'USER_FETCH',
        match: 'meta-externalfetcher'
    },
    {
        bot: 'MistralAI-User',
        vendor: 'Mistral',
        purpose: 'USER_FETCH',
        match: 'mistralai-user'
    },
    {
        bot: 'DuckAssistBot',
        vendor: 'DuckDuckGo',
        purpose: 'USER_FETCH',
        match: 'duckassistbot'
    },
    {
        bot: 'Applebot-Extended',
        vendor: 'Apple',
        purpose: 'TRAINING',
        match: 'applebot-extended'
    },
    {
        bot: 'Amazonbot',
        vendor: 'Amazon',
        purpose: 'TRAINING',
        match: 'amazonbot'
    },
    {
        bot: 'CCBot',
        vendor: 'Common Crawl',
        purpose: 'TRAINING',
        match: 'ccbot'
    },
    {
        bot: 'Bytespider',
        vendor: 'ByteDance',
        purpose: 'TRAINING',
        match: 'bytespider'
    },
    {
        bot: 'cohere-ai',
        vendor: 'Cohere',
        purpose: 'TRAINING',
        match: 'cohere-ai'
    },
    {
        bot: 'YouBot',
        vendor: 'You.com',
        purpose: 'SEARCH',
        match: 'youbot'
    },
    {
        bot: 'Grok',
        vendor: 'xAI',
        purpose: 'USER_FETCH',
        match: 'grok'
    }
];
// Page families whose second segment is a record id or slug (one page per job, employer, school...). A crawler reads
// each of them once, so storing the full path made ~530,000 one-hit rows in 16 days. They are stored as `/<family>/*`.
// Families with a bounded, useful set of pages (places, salaries, skills, rankings, tools...) keep their full path.
const COLLAPSED_FAMILIES = new Set([
    'jobs',
    'employers',
    'prepared',
    'conferences',
    'higher-education',
    'search-firms',
    'associations',
    'network'
]);
function crawlerPathKey(path) {
    const [, family, second] = path.split('/');
    return family && second && COLLAPSED_FAMILIES.has(family) ? `/${family}/*` : path;
}
const AI_CRAWLER_SAMPLE = 20;
function crawlerSampleWeight(crawler, random) {
    if (crawler.purpose === 'USER_FETCH') return 1;
    return random < 1 / AI_CRAWLER_SAMPLE ? AI_CRAWLER_SAMPLE : 0;
}
const AI_CRAWLER_RETENTION_DAYS = 35;
function matchAiCrawler(userAgent) {
    if (!userAgent) return null;
    const lower = userAgent.toLowerCase();
    return AI_CRAWLERS.find((c)=>lower.includes(c.match)) ?? null;
}
}),
"[project]/src/lib/http/org-portal-path.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "orgPortalPathOnMainSite",
    ()=>orgPortalPathOnMainSite
]);
// A college or workforce portal address typed on the main site. With org
// subdomains on, the portal's own links are /<slug>/<workspace>/... on
// workforce. or highered. (src/lib/org-hosts.ts). Typed on the main host they
// 404 (404 alerts, 2026-11-17: /demo-one-louisville-87f7f/jobs/all).
// Send them to /i/<slug>/..., whose layout moves to the org's own host.
// Only when the first segment is not a site route and the second is a portal
// workspace, so no real page is ever redirected.
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/app-top-level.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$higher$2d$ed$2f$workspaces$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/higher-ed/workspaces.ts [middleware] (ecmascript)");
;
;
const WORKSPACE_PATHS = new Set(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$higher$2d$ed$2f$workspaces$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["WORKSPACES"].map((w)=>w.homePath));
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function orgPortalPathOnMainSite(pathname) {
    const [, slug, workspace] = pathname.split('/');
    if (!slug || !workspace || __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["APP_TOP_LEVEL"].has(slug) || !SLUG.test(slug)) return null;
    if (!WORKSPACE_PATHS.has(workspace)) return null;
    return `/i${pathname}`;
}
}),
"[project]/src/lib/http/trailing-punctuation.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "stripTrailingPunctuation",
    ()=>stripTrailingPunctuation
]);
// A link copied out of a sentence often keeps the sentence's punctuation ("see launchyournextchapter.com/after-a-layoff."),
// and no route ends in one of these characters, so the address 404s. Returns the address without it, or null when there
// is nothing to strip. A file extension (/feed.xml) never ends in punctuation, so it is never touched.
const TRAILING = /(?:[.,;:!?)\]'"]|%22|%27|%29|%5D)+$/i;
function stripTrailingPunctuation(pathname) {
    if (!TRAILING.test(pathname)) return null;
    const clean = pathname.replace(TRAILING, '');
    if (clean === pathname || clean === '' || clean === '/') return null;
    return clean;
}
}),
"[project]/src/lib/http/truncated-top-level.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "completeTruncatedTopLevel",
    ()=>completeTruncatedTopLevel
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/app-top-level.ts [middleware] (ecmascript)");
;
// A link cut off where an email or chat wrapped it, usually at a hyphen ("launchyournextchapter.com/economic-", 404 alert
// 2026-11-19). When the address is one segment that is the start of exactly one public top-level route, send it there.
// Only the top level: a cut-off slug deeper down could match the wrong employer or place.
const NOT_PUBLIC = new Set([
    'api',
    'auth',
    'dev-preview',
    'functions',
    'ingest'
]);
const TARGETS = [
    ...__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["APP_TOP_LEVEL"]
].filter((r)=>!r.includes('.') && !NOT_PUBLIC.has(r));
const MIN_PREFIX = 4;
function completeTruncatedTopLevel(pathname) {
    const m = /^\/([a-z0-9-]+)\/?$/.exec(pathname);
    if (!m) return null;
    const seg = m[1];
    if (seg.length < MIN_PREFIX || __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["APP_TOP_LEVEL"].has(seg)) return null;
    const matches = TARGETS.filter((r)=>r.startsWith(seg));
    return matches.length === 1 ? `/${matches[0]}` : null;
}
}),
"[project]/src/lib/http/user-agent.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Lightweight signature match against known bot/crawler/monitoring-tool
// user-agent substrings — no external service, just enough to sort a daily
// visitor digest without treating every visitor as worth a paid lookup.
__turbopack_context__.s([
    "BOT_SIGNATURES",
    ()=>BOT_SIGNATURES,
    "USER_AGENT_CLASS_SORT_ORDER",
    ()=>USER_AGENT_CLASS_SORT_ORDER,
    "classifyUserAgent",
    ()=>classifyUserAgent
]);
const BOT_SIGNATURES = [
    'bot',
    'crawler',
    'spider',
    'slurp',
    'archiver',
    'facebookexternalhit',
    'discordbot',
    'slackbot',
    'telegrambot',
    'whatsapp',
    'linkedinbot',
    'twitterbot',
    'pinterest',
    'headlesschrome',
    'phantomjs',
    'python-requests',
    'python-urllib',
    'curl/',
    'wget/',
    'java/',
    'go-http-client',
    'okhttp',
    'scrapy',
    'node-fetch',
    'axios/',
    'postmanruntime',
    'uptimerobot',
    'pingdom',
    'statuscake',
    'monitor',
    'ahrefs',
    'semrush',
    'mj12',
    'dotbot',
    'petalbot',
    'bytespider',
    'applebot',
    // Chrome on desktop Linux. On 2026-10-26 one automated browser with this exact string visited 413 different
    // addresses in 78 minutes, one page each, with no referrer, and made up 56% of 30 days of "human" views. A user
    // agent cannot tell it from a person on Linux Chrome, so real Linux Chrome visitors are counted as bots too, a few
    // in a hundred on a site for white-collar job seekers. Linux Firefox and Android Chrome do not match this string.
    '(x11; linux x86_64) applewebkit/537.36 (khtml, like gecko) chrome/',
    // A scripted browser on a ChromeOS build string: it walks the same page set (/places, /industries, /functions,
    // /conferences, /jobs/title) from India and the US, several pages in the same second. 66 views in 7 days as of 2026-11-12.
    'cros x86_64 14541'
];
function classifyUserAgent(userAgent) {
    if (!userAgent) return 'unknown';
    const lower = userAgent.toLowerCase();
    return BOT_SIGNATURES.some((signature)=>lower.includes(signature)) ? 'bot' : 'human';
}
const USER_AGENT_CLASS_SORT_ORDER = {
    human: 0,
    unknown: 1,
    bot: 2
};
}),
"[project]/src/lib/jobs/fit-job-cookie.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// "Check my fit" on a public job page starts onboarding for someone who may already have an account. The job's id is kept in
// a short-lived cookie so that, if the email turns out to belong to a registered account, "Log in" goes back to that job in the
// portal instead of the dashboard. A flag for where to land, never a credential. No server-only imports: the proxy sets it.
__turbopack_context__.s([
    "FIT_JOB_COOKIE",
    ()=>FIT_JOB_COOKIE,
    "FIT_JOB_MAX_AGE_SECONDS",
    ()=>FIT_JOB_MAX_AGE_SECONDS,
    "fitJobFromSearch",
    ()=>fitJobFromSearch,
    "fitJobNext",
    ()=>fitJobNext
]);
const FIT_JOB_COOKIE = 'nc_fit_job';
const FIT_JOB_MAX_AGE_SECONDS = 24 * 60 * 60;
const JOB_ID = /^c[a-z0-9]{20,32}$/;
function fitJobFromSearch(search) {
    const q = new URLSearchParams(search);
    const job = q.get('job') ?? '';
    return q.get('from') === 'jobs_page' && JOB_ID.test(job) ? job : null;
}
function fitJobNext(cookieValue) {
    return cookieValue && JOB_ID.test(cookieValue) ? `/dashboard/jobs/${cookieValue}?src=check_fit` : undefined;
}
}),
"[project]/src/lib/jobs/portal-job-redirect.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "portalJobPath",
    ()=>portalJobPath
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$segments$2f$industry$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/segments/industry-options.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$fit$2d$job$2d$cookie$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/jobs/fit-job-cookie.ts [middleware] (ecmascript)");
;
;
// A signed-in member who lands on a public job page, the public job search or a job-title, entry-level, industry or job-type page (a result, Google, a shared link, an old email)
// is sent to the same thing inside the portal, with their search carried over. There the save, the apply and the
// follow-up are recorded on their profile and the list is ranked for them; on the public page they are not.
// Crawlers and signed-out visitors carry no session cookie, so the public pages (and their cache) are untouched.
const PUBLIC_JOB_PATH = /^\/jobs\/(c[a-z0-9]{20,32})\/?$/;
const SEARCH_KEYS = [
    'q',
    'loc',
    'remote'
];
// What the public entry-level pages list: early-career and entry-level together (job-seniority.ts ENTRY_AND_EARLY_PARAM; a test keeps them equal, so the proxy imports nothing).
const ENTRY_AND_EARLY = 'EARLY_CAREER,ENTRY_LEVEL';
const ENTRY_HUB = /^\/jobs\/entry-level(?:\/category\/[a-z0-9-]{2,60})?\/?$/;
const ENTRY_ROLE_PAGE = /^\/jobs\/entry-level\/([a-z0-9-]{3,80})(?:\/([a-z0-9-]{2,60}))?\/?$/;
// Industry pages: every one redirects, to the board's industry filter (the same rules as the public page, segments/defs.ts), so a
// member sees the page's own jobs ranked for them. A slug that is no industry stays on the public page. src/test/industry-filter.test.ts
// keeps the list equal to the definitions.
const INDUSTRY_PAGE = /^\/jobs\/industry\/([a-z0-9-]{2,60})(?:\/[a-z0-9-]{1,40})?\/?$/;
const TYPE_PAGE = /^\/jobs\/type\/([a-z-]{3,20})\/?$/;
// Job-type pages: remote and hybrid are the work arrangement; the rest are the work types the portal board offers
// (work-type.ts: an interim job is a contract job there).
const TYPE_PARAMS = {
    remote: [
        'remote',
        'remote'
    ],
    hybrid: [
        'remote',
        'hybrid'
    ],
    contract: [
        'types',
        'contract'
    ],
    'part-time': [
        'types',
        'part_time'
    ],
    interim: [
        'types',
        'contract'
    ]
};
const TITLE_PAGE = /^\/jobs\/title\/([a-z0-9-]{3,80})(?:\/([a-z0-9-]{2,60}))?\/?$/;
const words = (slug)=>slug.split('-').filter(Boolean).join(' ');
const titleCase = (slug)=>words(slug).replace(/\b[a-z]/g, (c)=>c.toUpperCase());
/** "texas" is the state; "chicago-il" is the city and its state code (job-title-places.ts parsePlace). */ function placeSearch(place) {
    const city = /^([a-z0-9-]+)-([a-z]{2})$/.exec(place);
    return city ? `${titleCase(city[1])}, ${city[2].toUpperCase()}` : titleCase(place);
}
function portalJobPath(pathname, hasSession, search = '') {
    if (!hasSession) return null;
    // "Check my fit" on a public job page (the first onboarding step, with the job's id): a member already has an account and a
    // résumé, so they go to the job inside the portal, where the fit is shown, instead of starting onboarding again.
    if (pathname === '/onboarding/desire') {
        const job = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$fit$2d$job$2d$cookie$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["fitJobFromSearch"])(search);
        return job ? `/dashboard/jobs/${job}?src=check_fit` : null;
    }
    const m = PUBLIC_JOB_PATH.exec(pathname);
    if (m) return `/dashboard/jobs/${m[1]}?src=public_page`;
    // Entry-level pages: the board's early-career and entry-level groups (2-5 and 0-2 years), with the role and place when the page has them.
    if (ENTRY_HUB.test(pathname)) return `/dashboard/find-my-job?${new URLSearchParams({
        from: 'public',
        seniority: ENTRY_AND_EARLY
    }).toString()}`;
    const er = ENTRY_ROLE_PAGE.exec(pathname);
    if (er) {
        const to = new URLSearchParams({
            from: 'public',
            seniority: ENTRY_AND_EARLY,
            q: words(er[1])
        });
        if (er[2]) to.set('loc', placeSearch(er[2]));
        return `/dashboard/find-my-job?${to.toString()}`;
    }
    // Industry pages: the industry filter (above).
    const ind = INDUSTRY_PAGE.exec(pathname);
    if (ind && !__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$segments$2f$industry$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["INDUSTRY_SLUGS"].has(ind[1])) return null;
    if (ind) return `/dashboard/find-my-job?${new URLSearchParams({
        from: 'public',
        industry: ind[1]
    }).toString()}`;
    const ty = TYPE_PAGE.exec(pathname);
    if (ty && TYPE_PARAMS[ty[1]]) {
        const [key, value] = TYPE_PARAMS[ty[1]];
        return `/dashboard/find-my-job?${new URLSearchParams({
            from: 'public',
            [key]: value
        }).toString()}`;
    }
    const t = TITLE_PAGE.exec(pathname);
    if (t) {
        const to = new URLSearchParams({
            from: 'public',
            q: words(t[1])
        });
        if (t[2]) to.set('loc', placeSearch(t[2]));
        return `/dashboard/find-my-job?${to.toString()}`;
    }
    if (pathname === '/jobs' || pathname === '/jobs/') {
        const from = new URLSearchParams(search);
        const to = new URLSearchParams();
        to.set('from', 'public');
        for (const k of SEARCH_KEYS){
            const v = from.get(k);
            if (v) to.set(k, v.slice(0, 200));
        }
        const qs = to.toString();
        return `/dashboard/find-my-job${qs ? `?${qs}` : ''}`;
    }
    return null;
}
}),
"[project]/src/lib/org-hosts.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Where college and workforce org portals live. With org subdomains on
// (NEXT_PUBLIC_ORG_SUBDOMAINS=1), each kind has its own host, like admin:
//   workforce.launchyournextchapter.com/<slug>   highered.launchyournextchapter.com/<slug>
// Cookies there are host-only, so a portal session never shares a cookie jar
// with the main site. Off (dev, previews, until Supabase allows the
// subdomains' redirect URLs): /workforce/<slug> and /highered/<slug> on the
// main host. Either way the app itself is served from /i/<slug>.
// No server-only imports: the proxy and client components read this too.
__turbopack_context__.s([
    "MAIN_SITE_SEGMENTS",
    ()=>MAIN_SITE_SEGMENTS,
    "ORG_SUBDOMAINS_ON",
    ()=>ORG_SUBDOMAINS_ON,
    "mainOrigin",
    ()=>mainOrigin,
    "orgAppPath",
    ()=>orgAppPath,
    "orgAppUrl",
    ()=>orgAppUrl,
    "orgCallbackOrigin",
    ()=>orgCallbackOrigin,
    "orgKindForHost",
    ()=>orgKindForHost,
    "orgLoginPath",
    ()=>orgLoginPath,
    "orgOrigin",
    ()=>orgOrigin
]);
const ORG_SUBDOMAINS_ON = ("TURBOPACK compile-time value", "1") === '1';
const APP_URL = ("TURBOPACK compile-time value", "https://launchyournextchapter.com") || 'http://localhost:3000';
function mainOrigin() {
    return new URL(APP_URL).origin;
}
function orgOrigin(kind) {
    const u = new URL(APP_URL);
    return `${u.protocol}//${kind}.${u.host}`;
}
function orgKindForHost(host) {
    if (!host) return null;
    if (host.startsWith('workforce.')) return 'workforce';
    if (host.startsWith('highered.')) return 'highered';
    return null;
}
const MAIN_SITE_SEGMENTS = new Set([
    'join',
    'welcome',
    'rapid',
    'for-alumni',
    'checkin',
    'unsubscribe',
    'give',
    'outcomes',
    'report',
    'mentor',
    'view',
    'partner',
    'newcomers',
    'members'
]);
function orgAppPath(slug, kind, rest = '') {
    return ("TURBOPACK compile-time truthy", 1) ? `/${slug}${rest}` : "TURBOPACK unreachable";
}
function orgAppUrl(slug, kind, rest = '') {
    return ("TURBOPACK compile-time truthy", 1) ? `${orgOrigin(kind)}/${slug}${rest}` : "TURBOPACK unreachable";
}
function orgLoginPath(kind) {
    return ("TURBOPACK compile-time truthy", 1) ? '/login' : "TURBOPACK unreachable";
}
function orgCallbackOrigin(kind) {
    return ("TURBOPACK compile-time truthy", 1) ? orgOrigin(kind) : "TURBOPACK unreachable";
}
}),
"[project]/src/lib/organizations/front-door.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "CUSTOMER_SUBDOMAINS_ON",
    ()=>CUSTOMER_SUBDOMAINS_ON,
    "customerSlugForHost",
    ()=>customerSlugForHost,
    "frontDoorUrl",
    ()=>frontDoorUrl,
    "isReservedSlug",
    ()=>isReservedSlug,
    "portalLinks",
    ()=>portalLinks
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$organizations$2f$portals$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/organizations/portals.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/org-hosts.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/portal-hosts.ts [middleware] (ecmascript)");
;
;
;
const CUSTOMER_SUBDOMAINS_ON = process.env.NEXT_PUBLIC_CUSTOMER_SUBDOMAINS === '1';
const APP_URL = ("TURBOPACK compile-time value", "https://launchyournextchapter.com") || 'http://localhost:3000';
// Host labels that belong to the app, so a customer can never take one.
const RESERVED = new Set([
    'www',
    'admin',
    'api',
    'app',
    'mail',
    'ftp',
    'highered',
    'workforce',
    'recruiter',
    'coach',
    'organization',
    'candidate',
    'p',
    'i'
]);
const isReservedSlug = (slug)=>RESERVED.has(slug);
function customerSlugForHost(host, appUrl = APP_URL) {
    if (!host) return null;
    const base = new URL(appUrl).host;
    const bare = host.toLowerCase();
    if (!bare.endsWith(`.${base}`)) return null;
    const label = bare.slice(0, -(base.length + 1));
    if (!/^[a-z0-9][a-z0-9-]*$/.test(label) || RESERVED.has(label)) return null;
    return label;
}
function frontDoorUrl(slug, appUrl = APP_URL, subdomains = CUSTOMER_SUBDOMAINS_ON) {
    const u = new URL(appUrl);
    return subdomains ? `${u.protocol}//${slug}.${u.host}` : `${u.origin}/p/${slug}`;
}
function portalLinks(slug, types) {
    return types.filter((t)=>(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$organizations$2f$portals$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalMeta"])(t).available).map((type)=>{
        const m = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$organizations$2f$portals$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalMeta"])(type);
        const href = type === 'HIGHER_ED' ? (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgAppUrl"])(slug, 'highered') : (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["urlForAppPath"])(m.signInPath);
        return {
            type,
            label: m.label,
            blurb: m.blurb,
            href
        };
    });
}
}),
"[project]/src/lib/organizations/portals.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// The six portal types an organization can own, and the connections between them.
// Pure data and rules; nothing here touches the database.
__turbopack_context__.s([
    "INTEGRATIONS",
    ()=>INTEGRATIONS,
    "PORTALS",
    ()=>PORTALS,
    "integrationApplies",
    ()=>integrationApplies,
    "isPortalType",
    ()=>isPortalType,
    "portalMeta",
    ()=>portalMeta,
    "resolveIntegrations",
    ()=>resolveIntegrations
]);
const PORTALS = [
    {
        type: 'HIGHER_ED',
        label: 'Higher education',
        blurb: 'Alumni and student career services, mentoring, giving and outcomes.',
        available: true,
        peopleLabel: 'Alumni',
        signInPath: '/auth/login'
    },
    {
        type: 'OUTPLACEMENT',
        label: 'Outplacement',
        blurb: 'Seats for laid-off employees, a roster, a scorecard and invoices.',
        available: true,
        peopleLabel: 'Participants',
        signInPath: '/employer/login'
    },
    {
        type: 'WORKFORCE',
        label: 'Workforce board',
        blurb: 'Participants, providers and WIOA reporting. Built on the higher education engine.',
        available: false,
        peopleLabel: 'Participants',
        signInPath: '/auth/login'
    },
    {
        type: 'COACH',
        label: 'Coach or coaching firm',
        blurb: 'Clients, sessions, booking and impact reports.',
        available: true,
        peopleLabel: 'Clients',
        signInPath: '/support/coach/login'
    },
    {
        type: 'HIRING',
        label: 'Hiring team',
        blurb: 'Roles, a candidate inbox, scorecards and hiring analytics.',
        available: true,
        peopleLabel: 'Candidates',
        signInPath: '/talent/login'
    },
    {
        type: 'RECRUITER',
        label: 'Recruiter firm',
        blurb: 'Searches, consented introductions, submissions and placements.',
        available: true,
        peopleLabel: 'Candidates',
        signInPath: '/recruiters/login'
    }
];
// An Employees workspace (docs/specs/employer-sections.md) is an employer section, not something staff pick when creating an
// organization, so it is not in PORTALS (the create form lists those). Pages that show an organization's workspaces still
// need a label for it, so portalMeta answers for it (and for any future workspace type) instead of returning undefined.
const SECTION_META = {
    EMPLOYEES: {
        type: 'EMPLOYEES',
        label: 'Employees',
        blurb: 'Learning and development, retention and job retraining for current employees.',
        available: true,
        peopleLabel: 'Employees',
        signInPath: '/employer/login'
    }
};
function portalMeta(type) {
    return PORTALS.find((p)=>p.type === type) ?? SECTION_META[type] ?? {
        type,
        label: String(type),
        blurb: '',
        available: false,
        peopleLabel: 'People',
        signInPath: '/'
    };
}
function isPortalType(v) {
    return typeof v === 'string' && PORTALS.some((p)=>p.type === v);
}
const INTEGRATIONS = [
    {
        key: 'coachesServeMembers',
        label: 'Coaches serve this organization’s people',
        does: 'Members of the higher education or outplacement program can book the organization’s coaches, and sessions count toward the program.',
        needs: [
            'COACH',
            [
                'HIGHER_ED',
                'OUTPLACEMENT'
            ]
        ]
    },
    {
        key: 'recruitersMeetMembers',
        label: 'Recruiters can request introductions',
        does: 'The recruiter firm can ask to meet the program’s people. Each introduction still needs that person’s consent.',
        needs: [
            'RECRUITER',
            [
                'HIGHER_ED',
                'OUTPLACEMENT'
            ]
        ]
    },
    {
        key: 'hiringReachesMembers',
        label: 'Hiring team reaches this organization’s people',
        does: 'Roles the hiring team posts show to the program’s people first, and the hiring team sees Candidate+ members from the program.',
        needs: [
            'HIRING',
            [
                'HIGHER_ED',
                'OUTPLACEMENT'
            ]
        ]
    },
    {
        key: 'combinedOutcomes',
        label: 'One outcomes view across portals',
        does: 'The organization’s reports combine every portal it owns, with small groups hidden.',
        needs: [
            'HIGHER_ED',
            [
                'OUTPLACEMENT',
                'COACH',
                'RECRUITER',
                'HIRING'
            ]
        ]
    }
];
function integrationApplies(meta, owned) {
    const [first, second] = meta.needs;
    const seconds = Array.isArray(second) ? second : [
        second
    ];
    return owned.includes(first) && seconds.some((t)=>owned.includes(t));
}
function resolveIntegrations(stored, owned) {
    const flags = stored && typeof stored === 'object' ? stored : {};
    const out = {};
    for (const m of INTEGRATIONS){
        const applies = integrationApplies(m, owned);
        out[m.key] = applies && flags[m.key] !== false;
    }
    return out;
}
}),
"[project]/src/lib/paused-pages.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// The heavy public SEO pages that the PAUSE_HEAVY_PAGES emergency brake switches off (src/proxy.ts) and hides from
// crawlers (src/app/robots.ts). Their big aggregate queries once exhausted the database connection pool.
//
// PAUSE_HEAVY_PAGES=1 pauses every prefix below. A comma-separated list of prefixes (for example "/conferences,/places") pauses only those,
// so the pages can be switched back on one section at a time. Unset or anything else: nothing is paused.
__turbopack_context__.s([
    "HEAVY_PAGES_PAUSED",
    ()=>HEAVY_PAGES_PAUSED,
    "PAUSED_HEAVY_PREFIXES",
    ()=>PAUSED_HEAVY_PREFIXES,
    "pausedPrefixes",
    ()=>pausedPrefixes
]);
const PAUSED_HEAVY_PREFIXES = [
    '/industries',
    '/functions',
    '/conferences',
    '/associations',
    '/places',
    '/topics'
];
function pausedPrefixes(value = process.env.PAUSE_HEAVY_PAGES) {
    const v = (value ?? '').trim();
    if (v === '1') return PAUSED_HEAVY_PREFIXES;
    if (!v.startsWith('/')) return [];
    return v.split(',').map((p)=>p.trim()).filter((p)=>PAUSED_HEAVY_PREFIXES.includes(p));
}
const HEAVY_PAGES_PAUSED = ()=>pausedPrefixes().length > 0;
}),
"[project]/src/lib/portal-hosts.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Partner portals on their own subdomains, like admin. and workforce.:
//   recruiter.<site>      the recruiter portal       (served from /recruiters)
//   coach.<site>          the coach portal           (/support/coach)
//   employer.<site>       hiring (/talent), and outplacement, growth and
//                         learning (/employer, one employer account).
//                         Was organization.<site>, which now forwards here.
//   candidate.<site>      the job seeker's app       (/dashboard, /onboarding, ...)
// Cookies there are host-only, so each portal's session never shares a
// cookie jar with the main site. Each is switched on by name in
// NEXT_PUBLIC_PORTAL_SUBDOMAINS (comma list) once Supabase allows its
// redirect URL; off, the portal stays at its path on the main site.
// College and workforce portals: src/lib/org-hosts.ts.
// No server-only imports: the proxy and client components read this too.
__turbopack_context__.s([
    "CANDIDATE_ORG_PAGES",
    ()=>CANDIDATE_ORG_PAGES,
    "CANDIDATE_PATHS",
    ()=>CANDIDATE_PATHS,
    "HOSTS",
    ()=>HOSTS,
    "LEGACY_EMPLOYER_HOST_PREFIX",
    ()=>LEGACY_EMPLOYER_HOST_PREFIX,
    "appPathFor",
    ()=>appPathFor,
    "callbackOriginForAppPath",
    ()=>callbackOriginForAppPath,
    "confirmsOnCandidateHost",
    ()=>confirmsOnCandidateHost,
    "cookieForAppPath",
    ()=>cookieForAppPath,
    "hostForAppPath",
    ()=>hostForAppPath,
    "portalHostFor",
    ()=>portalHostFor,
    "portalHostOn",
    ()=>portalHostOn,
    "portalOrigin",
    ()=>portalOrigin,
    "publicPathFor",
    ()=>publicPathFor,
    "urlForAppPath",
    ()=>urlForAppPath
]);
const ON = new Set((("TURBOPACK compile-time value", "recruiter,coach,employer,candidate") || '').split(',').map((s)=>s.trim())// 'organization' is the employer host's old name.
.map((s)=>s === 'organization' ? 'employer' : s).filter(Boolean));
const portalHostOn = (h)=>ON.has(h);
const APP_URL = ("TURBOPACK compile-time value", "https://launchyournextchapter.com") || 'http://localhost:3000';
function portalOrigin(h) {
    const u = new URL(APP_URL);
    return `${u.protocol}//${h}.${u.host}`;
}
const LEGACY_EMPLOYER_HOST_PREFIX = 'organization.';
function portalHostFor(host) {
    if (!host) return null;
    for (const h of [
        'recruiter',
        'coach',
        'employer',
        'candidate'
    ])if (host.startsWith(`${h}.`)) return h;
    return null;
}
const CANDIDATE_PATHS = [
    '/dashboard',
    '/onboarding',
    '/alumni-plan',
    '/auth/login',
    '/auth/signup',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/magic-link',
    '/in',
    '/claim-reference'
];
const HOSTS = {
    recruiter: {
        mounts: [
            {
                at: '',
                path: '/recruiters',
                cookie: 'recruiter'
            }
        ],
        home: '/recruiters/dashboard',
        mainExact: [
            '/recruiters'
        ]
    },
    coach: {
        mounts: [
            {
                at: '',
                path: '/support/coach',
                cookie: 'coach'
            }
        ],
        home: '/support/coach',
        mainExact: []
    },
    employer: {
        mounts: [
            {
                at: '/hiring',
                path: '/talent',
                cookie: 'talent',
                index: '/talent/dashboard'
            },
            // Before /outplacement: publicPathFor takes the first mount that fits.
            {
                at: '/growth',
                path: '/employer/growth',
                cookie: 'employer'
            },
            {
                at: '/learning',
                path: '/employer/learning',
                cookie: 'employer'
            },
            {
                at: '/outplacement',
                path: '/employer',
                cookie: 'employer'
            }
        ],
        home: '/employer-home',
        mainExact: [
            '/talent'
        ]
    },
    candidate: {
        mounts: CANDIDATE_PATHS.map((p)=>({
                at: p,
                path: p
            })),
        home: '/dashboard',
        mainExact: []
    }
};
const under = (path, prefix)=>path === prefix || path.startsWith(`${prefix}/`);
const CANDIDATE_ORG_PAGES = /^\/i\/[a-z0-9-]+\/(join|welcome|rapid|checkin|unsubscribe|give|mentor)(\/|$)/;
function hostForAppPath(path) {
    if (portalHostOn('candidate') && CANDIDATE_ORG_PAGES.test(path)) return 'candidate';
    for (const h of Object.keys(HOSTS)){
        if (!portalHostOn(h)) continue;
        const c = HOSTS[h];
        if (c.mainExact.includes(path)) continue;
        if (c.mounts.some((m)=>under(path, m.path))) return h;
    }
    return null;
}
function publicPathFor(h, appPath) {
    const m = HOSTS[h].mounts.find((x)=>under(appPath, x.path));
    if (!m) return appPath;
    const rest = appPath.slice(m.path.length);
    return `${m.at}${rest}` || '/';
}
function appPathFor(h, publicPath) {
    const c = HOSTS[h];
    // Mounts with an `at` first (most specific), then a root mount.
    const ordered = [
        ...c.mounts
    ].sort((a, b)=>b.at.length - a.at.length);
    for (const m of ordered){
        if (m.at && publicPath === m.at && m.index) return {
            path: m.index,
            cookie: m.cookie
        };
        if (m.at && under(publicPath, m.at)) return {
            path: `${m.path}${publicPath.slice(m.at.length)}`,
            cookie: m.cookie
        };
        if (!m.at) return {
            path: `${m.path}${publicPath === '/' ? '' : publicPath}`,
            cookie: m.cookie
        };
    }
    return null;
}
function cookieForAppPath(h, appPath) {
    return HOSTS[h].mounts.find((m)=>under(appPath, m.path))?.cookie;
}
function urlForAppPath(appPath) {
    const h = hostForAppPath(appPath);
    return h ? `${portalOrigin(h)}${publicPathFor(h, appPath)}` : `${new URL(APP_URL).origin}${appPath}`;
}
function confirmsOnCandidateHost(path, search) {
    return portalHostOn('candidate') && path === '/auth/callback' && search.get('next') === 'secure-account' && !!search.get('token_hash');
}
function callbackOriginForAppPath(appPath) {
    const h = hostForAppPath(appPath);
    return h ? portalOrigin(h) : new URL(APP_URL).origin;
}
}),
"[project]/src/lib/regions/board-domain.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// An organization's job board on its own web address (jobs.liveinlou.com), pure: which hostnames are allowed, what the setting holds,
// the DNS record the organization adds, which requests the proxy treats as a board host, and whether our credit shows.
//
// The setting lives in Institution.enabledFeatures.boardDomain. The organization's admin enters the hostname (Admin › Branding); a
// NextChapter admin adds it to the Vercel project (src/lib/regions/board-domain-vercel.ts, /support/admin/institutions); the status
// moves from requested to pending DNS to verified. src/test/board-domain.test.ts covers these rules.
__turbopack_context__.s([
    "DEFAULT_CNAME_TARGET",
    ()=>DEFAULT_CNAME_TARGET,
    "STATUS_LABEL",
    ()=>STATUS_LABEL,
    "bareHost",
    ()=>bareHost,
    "cleanBoardHost",
    ()=>cleanBoardHost,
    "dnsRecordFor",
    ()=>dnsRecordFor,
    "isBoardHost",
    ()=>isBoardHost,
    "readBoardDomain",
    ()=>readBoardDomain,
    "readableAccent",
    ()=>readableAccent,
    "showCredit",
    ()=>showCredit
]);
const DEFAULT_CNAME_TARGET = 'cname.vercel-dns.com';
/**
 * Hosts that are ours, so never an organization's board: the main site and its subdomains, Vercel's own addresses, local development,
 * and the other site this project serves. A new domain added to the Vercel project for anything but a board must be listed here, or the
 * proxy will treat it as a board host (and show "not connected").
 */ const OUR_HOSTS = /^(?:(?:[a-z0-9-]+\.)*launchyournextchapter\.com|(?:www\.)?noexperienceneeded\.ai|[a-z0-9-]+\.vercel\.app|localhost|\d{1,3}(?:\.\d{1,3}){3}|\[::1\])$/;
const bareHost = (host)=>(host ?? '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
function isBoardHost(host) {
    const h = bareHost(host);
    return !!h && h.includes('.') && !OUR_HOSTS.test(h);
}
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
function cleanBoardHost(raw) {
    let v = raw.trim().toLowerCase();
    v = v.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');
    if (!v) return {
        error: 'Enter the address, for example jobs.yourdomain.com.'
    };
    const labels = v.split('.');
    if (labels.length < 3 || !labels.every((l)=>LABEL.test(l)) || !/^[a-z]{2,}$/.test(labels[labels.length - 1])) {
        return {
            error: 'Use a subdomain of your own website, for example jobs.yourdomain.com (not the bare domain, which would move your whole site).'
        };
    }
    if (!isBoardHost(v)) return {
        error: 'That address belongs to NextChapter or Vercel. Use a subdomain of your own website.'
    };
    if (v.length > 253) return {
        error: 'That address is too long.'
    };
    return {
        host: v
    };
}
function readBoardDomain(enabledFeatures) {
    const f = enabledFeatures && typeof enabledFeatures === 'object' ? enabledFeatures : {};
    const d = f.boardDomain;
    if (!d || typeof d !== 'object' || typeof d.host !== 'string') return null;
    const status = d.status === 'pending_dns' || d.status === 'verified' || d.status === 'error' ? d.status : 'requested';
    return {
        ...d,
        host: d.host,
        status,
        requestedAt: typeof d.requestedAt === 'string' ? d.requestedAt : new Date(0).toISOString()
    };
}
function dnsRecordFor(d) {
    const sub = d.host.split('.').slice(0, -2).join('.');
    return {
        type: 'CNAME',
        name: sub || d.host,
        value: d.cnameTarget || DEFAULT_CNAME_TARGET
    };
}
const STATUS_LABEL = {
    requested: 'Waiting for NextChapter to connect it',
    pending_dns: 'Waiting for your DNS record',
    verified: 'Live',
    error: 'Needs attention'
};
const showCredit = (plan)=>plan === 'FREE';
function readableAccent(hex) {
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
    const ch = (i)=>{
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const lum = 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
    return 1.05 / (lum + 0.05) >= 4.5 ? hex : null;
}
}),
"[project]/src/lib/regions/program-org-types.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Who gets the regional program package (owner, 2026-12-21): the "Your plan" tab, the Essentials/Complete gating and previews
// (./plan-items.ts), the partner benefits (./partner-benefits.ts) and the growth path bar (./growth-path.ts). One list, so a chamber
// gets exactly what an economic development organization gets. An organization that is both has one orgType, so it gets it once.
// Workforce boards, colleges, community organizations (and job centers) are not on it. Pure and client-safe.
__turbopack_context__.s([
    "REGIONAL_PROGRAM_ORG_TYPES",
    ()=>REGIONAL_PROGRAM_ORG_TYPES,
    "isRegionalProgramOrg",
    ()=>isRegionalProgramOrg
]);
const REGIONAL_PROGRAM_ORG_TYPES = [
    'ECONOMIC_DEVELOPMENT',
    'CHAMBER'
];
const isRegionalProgramOrg = (orgType)=>!!orgType && REGIONAL_PROGRAM_ORG_TYPES.includes(orgType);
}),
"[project]/src/lib/segments/industry-options.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// The industries a member can filter the board by, in the order of the public industry hub (src/lib/segments/defs.ts SEGMENTS).
// Kept apart from defs.ts, which holds every employer list and rule, so the filter's dropdown and the proxy stay small.
// src/test/industry-filter.test.ts keeps this list equal to defs.ts.
__turbopack_context__.s([
    "INDUSTRY_GROUP_ORDER",
    ()=>INDUSTRY_GROUP_ORDER,
    "INDUSTRY_OPTIONS",
    ()=>INDUSTRY_OPTIONS,
    "INDUSTRY_SLUGS",
    ()=>INDUSTRY_SLUGS
]);
const INDUSTRY_OPTIONS = [
    {
        slug: 'data-centers',
        name: 'Data centers',
        group: 'Technology and communications'
    },
    {
        slug: 'defense',
        name: 'Defense and aerospace',
        group: 'Built in America'
    },
    {
        slug: 'healthcare',
        name: 'Healthcare',
        group: 'Health and life sciences'
    },
    {
        slug: 'financial-services',
        name: 'Financial services',
        group: 'Finance and property'
    },
    {
        slug: 'real-estate',
        name: 'Real estate',
        group: 'Finance and property'
    },
    {
        slug: 'construction',
        name: 'Construction',
        group: 'Built in America'
    },
    {
        slug: 'retail',
        name: 'Retail',
        group: 'Consumer'
    },
    {
        slug: 'consumer-packaged-goods',
        name: 'Consumer packaged goods',
        group: 'Consumer'
    },
    {
        slug: 'restaurants',
        name: 'Restaurants',
        group: 'Consumer'
    },
    {
        slug: 'tourism-hospitality',
        name: 'Tourism and hospitality',
        group: 'Transportation and travel'
    },
    {
        slug: 'casino-gaming',
        name: 'Casino and gaming',
        group: 'Consumer'
    },
    {
        slug: 'sports',
        name: 'Sports',
        group: 'Media and sports'
    },
    {
        slug: 'tv',
        name: 'TV and streaming',
        group: 'Media and sports'
    },
    {
        slug: 'movies',
        name: 'Movies and film',
        group: 'Media and sports'
    },
    {
        slug: 'music',
        name: 'Music',
        group: 'Media and sports'
    },
    {
        slug: 'us-manufacturing',
        name: 'US manufacturing',
        group: 'Built in America'
    },
    {
        slug: 'automotive-ev',
        name: 'Automotive and EV',
        group: 'Built in America'
    },
    {
        slug: 'ai',
        name: 'AI',
        group: 'Technology and communications'
    },
    {
        slug: 'semiconductors',
        name: 'Semiconductors',
        group: 'Built in America'
    },
    {
        slug: 'shipbuilding',
        name: 'Shipbuilding and maritime',
        group: 'Built in America'
    },
    {
        slug: 'steel-aluminum',
        name: 'Steel, aluminum and metals',
        group: 'Built in America'
    },
    {
        slug: 'transportation-logistics',
        name: 'Transportation and logistics',
        group: 'Transportation and travel'
    },
    {
        slug: 'airlines-aviation',
        name: 'Airlines and aviation',
        group: 'Transportation and travel'
    },
    {
        slug: 'oil-and-gas',
        name: 'Oil and gas',
        group: 'Energy and resources'
    },
    {
        slug: 'utilities',
        name: 'Utilities and power',
        group: 'Energy and resources'
    },
    {
        slug: 'clean-energy',
        name: 'Clean energy and nuclear',
        group: 'Energy and resources'
    },
    {
        slug: 'telecom',
        name: 'Telecom',
        group: 'Technology and communications'
    },
    {
        slug: 'natural-resources',
        name: 'Mining and natural resources',
        group: 'Energy and resources'
    },
    {
        slug: 'nonprofits',
        name: 'Non-profits',
        group: 'Education and nonprofit'
    },
    {
        slug: 'foundation',
        name: 'Foundation',
        group: 'Education and nonprofit'
    },
    {
        slug: 'museum',
        name: 'Museum',
        group: 'Education and nonprofit'
    },
    {
        slug: 'education',
        name: 'Education',
        group: 'Education and nonprofit'
    },
    {
        slug: 'space',
        name: 'Space',
        group: 'Built in America'
    },
    {
        slug: 'robotics-automation',
        name: 'Robotics and automation',
        group: 'Technology and communications'
    },
    {
        slug: 'biotech-pharma',
        name: 'Biotech and pharma',
        group: 'Health and life sciences'
    }
];
const INDUSTRY_GROUP_ORDER = [
    'Built in America',
    'Technology and communications',
    'Energy and resources',
    'Transportation and travel',
    'Health and life sciences',
    'Finance and property',
    'Consumer',
    'Media and sports',
    'Education and nonprofit'
];
const INDUSTRY_SLUGS = new Set(INDUSTRY_OPTIONS.map((o)=>o.slug));
}),
"[project]/src/lib/supabase/cookie-options.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "SERVER_COOKIES_SECURE",
    ()=>SERVER_COOKIES_SECURE,
    "browserCookiesSecure",
    ()=>browserCookiesSecure,
    "sessionCookieOptions",
    ()=>sessionCookieOptions
]);
function sessionCookieOptions(name, secure) {
    return name ? {
        name,
        secure
    } : {
        secure
    };
}
const SERVER_COOKIES_SECURE = ("TURBOPACK compile-time value", "development") === 'production';
function browserCookiesSecure() {
    return ("TURBOPACK compile-time value", "undefined") !== 'undefined' && window.location.protocol === 'https:';
}
}),
"[project]/src/lib/supabase/middleware.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "updateSession",
    ()=>updateSession
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$supabase$2f$ssr$2f$dist$2f$module$2f$createServerClient$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/@supabase/ssr/dist/module/createServerClient.js [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/server.js [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/supabase/portal.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/portal-hosts.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/supabase/cookie-options.ts [middleware] (ecmascript)");
;
;
;
;
;
// Whether ANY Supabase session cookie is present for the relevant portal —
// checked with startsWith (not equality) because @supabase/ssr chunks a
// large token across suffixed cookies ('sb-admin-auth-token.0', '.1', ...)
// when it doesn't fit in one cookie. For the default/candidate portal
// (cookieBaseName undefined — no explicit cookieOptions.name is passed to
// createServerClient there), fall back to Supabase's own generic naming
// convention ('sb-<project-ref>-auth-token') rather than hardcoding the
// project ref.
function hasSupabaseSessionCookie(request, cookieBaseName) {
    return request.cookies.getAll().some((c)=>cookieBaseName ? c.name.startsWith(cookieBaseName) : c.name.startsWith('sb-') && c.name.includes('auth-token'));
}
async function updateSession(request, opts = {}) {
    const respond = ()=>opts.rewriteTo ? __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].rewrite(opts.rewriteTo, {
            request
        }) : __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].next({
            request
        });
    // Forward the pathname as a REQUEST header (not a response header) so
    // headers().get('x-pathname') in Server Component layouts (e.g.
    // src/app/dashboard/layout.tsx) can actually see it — setting a header on
    // the response only reaches the browser, not Next.js's internal request
    // processing. request.headers is mutated in place, so this survives the
    // supabaseResponse reassignment in the setAll cookie-refresh branch below.
    request.headers.set('x-pathname', request.nextUrl.pathname);
    request.headers.set('x-search', request.nextUrl.search);
    let supabaseResponse = respond();
    if ("TURBOPACK compile-time falsy", 0) //TURBOPACK unreachable
    ;
    // Each non-candidate portal gets its own session cookie (see
    // src/lib/supabase/portal.ts) — refreshing the RIGHT one per request
    // matters, not just cosmetic: this is the only place any portal's access
    // token gets silently refreshed, so a portal whose cookie never gets
    // refreshed here would hard-expire on its Supabase access-token TTL with
    // no recovery path.
    const portal = opts.portal ?? (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalForPath"])(request.nextUrl.pathname);
    const portalCookieName = portal ? __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["PORTAL_COOKIE_NAMES"][portal] : undefined;
    // supabase.auth.getUser() is a real network round-trip to Supabase's auth
    // server — a real, measured site-wide latency source (this call alone was
    // ~1.6s of a ~1.7s page load in profiling) when it runs unconditionally on
    // every single request, including the vast majority of traffic that's a
    // session-less visitor on a public page with nothing to refresh at all.
    // Skipping it when no relevant session cookie is present is safe: `user`
    // stays exactly what it already is for a session-less visitor (there is
    // none), so the isProtected redirect logic below is unaffected — an
    // anonymous visitor hitting a protected path still redirects correctly,
    // just without the wasted round trip.
    let user = null;
    if (hasSupabaseSessionCookie(request, portalCookieName)) {
        const supabase = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$supabase$2f$ssr$2f$dist$2f$module$2f$createServerClient$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["createServerClient"])(("TURBOPACK compile-time value", "https://example.supabase.co"), ("TURBOPACK compile-time value", "x"), {
            cookieOptions: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["sessionCookieOptions"])(portalCookieName, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["SERVER_COOKIES_SECURE"]),
            cookies: {
                getAll () {
                    return request.cookies.getAll();
                },
                setAll (cookiesToSet) {
                    cookiesToSet.forEach(({ name, value })=>request.cookies.set(name, value));
                    supabaseResponse = respond();
                    cookiesToSet.forEach(({ name, value, options })=>supabaseResponse.cookies.set(name, value, options));
                }
            }
        });
        // Refreshes the session token if expired. Required so Server Components
        // reading cookies always see a valid session.
        const result = await supabase.auth.getUser();
        user = result.data.user;
    }
    // /onboarding is intentionally NOT protected here — a first-time visitor
    // has no session at all yet (not even anonymous), and /onboarding/desire
    // (the first step) is what lazily starts one on submit. Gating it here
    // would bounce them to a login page that implies a password is required,
    // before they've done anything. Per-page redirect logic
    // (getCandidateProfileForUser) handles routing a truly session-less
    // visitor to /onboarding/desire instead.
    // /talent/signup is intentionally NOT protected — same reasoning as
    // /onboarding above: a first-time hiring-manager visitor has no session
    // yet, and the signup form is what creates one.
    // /talent/seats/accept is intentionally NOT protected — an invited
    // teammate with no NextChapter account yet must be able to view the
    // invite and create one; the page itself handles the logged-in-vs-not
    // branching once loaded.
    // /talent/login and /talent/forgot-password are public auth pages by
    // definition — a signed-out visitor (including Googlebot) must be able
    // to load them without being redirected to /auth/login first. Missing
    // these two caused a real "Page with redirect" indexing issue: Google
    // discovered /talent/login via the public /for-organizations page and
    // got redirected every time it crawled.
    // /noexperience/employers is NEN's own portal — an unauthenticated hit must
    // land on NEN's own login, not the main site's /auth/login, or it stops
    // feeling like its own product the moment someone gets bounced.
    // /noexperience/employers/contests/entry is a public, no-account entry link
    // (see CrucibleContestEntry.token) — a candidate with no NextChapter
    // account must be able to open and submit it.
    // /eqoveriq/contributors is EQoverIQ's own portal — same "must land on
    // its own login, not the main site's" reasoning as NEN's employer portal.
    // Recruiter/coach/talent/employer/admin are gated here too, now that each
    // has its own real, refreshable session (see portalForPath above) — this
    // is on top of, not instead of, each portal's own page-level
    // getCurrentX()/requireAdmin() check, which stays in place as a backstop.
    // See PROTECTED_APP_PATH_PREFIXES's own comment in portal.ts — single
    // source of truth, also read by HomepageVisitTracker's public-page gate.
    // The page actually served (a portal host serves /recruiters/... at /...).
    const appPath = opts.rewriteTo?.pathname ?? request.nextUrl.pathname;
    const protectedPaths = __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["PROTECTED_APP_PATH_PREFIXES"];
    const publicExceptions = [
        '/talent/signup',
        '/talent/seats/accept',
        '/talent/login',
        '/talent/forgot-password',
        '/noexperience/employers/signup',
        '/noexperience/employers/login',
        '/noexperience/employers/forgot-password',
        '/noexperience/employers/contests/entry',
        '/eqoveriq/contributors/signup',
        '/eqoveriq/contributors/login',
        '/eqoveriq/contributors/forgot-password',
        '/recruiters/signup',
        '/recruiters/login',
        '/recruiters/forgot-password',
        '/recruiters/start',
        '/support/coach/signup',
        '/support/coach/login',
        '/support/coach/forgot-password',
        '/employer/login',
        '/employer/signup',
        '/employer/forgot-password',
        '/employer/seats/accept',
        '/employer/invite/accept',
        '/support/admin/login',
        '/support/admin/forgot-password'
    ];
    // Public marketing pages that sit exactly on a protected portal prefix.
    // Matched exactly, so the portal's own subroutes stay gated. /recruiters
    // was redirecting logged-out visitors (and Googlebot) to /recruiters/login
    // even though it is the recruiter landing page listed in the sitemap.
    const publicExactPaths = [
        '/recruiters'
    ];
    const isProtected = protectedPaths.some((path)=>(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["pathStartsWith"])(appPath, path)) && !publicExceptions.some((path)=>(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["pathStartsWith"])(appPath, path)) && !publicExactPaths.includes(appPath);
    if (!user && isProtected) {
        const redirectUrl = request.nextUrl.clone();
        // A lapsed member sent here from a public job page (the marker cookie outlives the login) goes back to that job page, not a login wall:
        // they see the job and Apply (which asks for an email), with the sign-in prompt on the page. `?stay=1` stops the proxy sending them here again.
        const fromPublicJob = /^\/dashboard\/jobs\/(c[a-z0-9]{20,32})\/?$/.exec(appPath);
        if (fromPublicJob && request.nextUrl.searchParams.get('src') === 'public_page' && (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostFor"])(request.headers.get('host')) === 'candidate' && ("TURBOPACK compile-time value", "https://launchyournextchapter.com")) {
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${("TURBOPACK compile-time value", "https://launchyournextchapter.com").replace(/\/$/, '')}/jobs/${fromPublicJob[1]}?stay=1`);
        }
        const portalLoginPath = Object.entries({
            '/noexperience/employers': '/noexperience/employers/login',
            '/eqoveriq/contributors': '/eqoveriq/contributors/login',
            ...Object.fromEntries(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["PORTAL_APP_SUBROUTES"].talent.map((p)=>[
                    p,
                    '/talent/login'
                ])),
            '/recruiters': '/recruiters/login',
            '/support/coach': '/support/coach/login',
            '/employer': '/employer/login',
            '/support/admin': '/support/admin/login'
        }).find(([prefix])=>(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["pathStartsWith"])(appPath, prefix))?.[1];
        // On a portal's own host, send them to its public addresses
        // (/hiring/login?next=/hiring/roles), not the app paths behind them.
        const h = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostFor"])(request.headers.get('host'));
        const pub = (p)=>h && (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostOn"])(h) ? (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["publicPathFor"])(h, p) : p;
        redirectUrl.pathname = pub(portalLoginPath ?? '/auth/login');
        // The candidate app keeps the page's own query (a search carried in from a public page, a job's source) through the login.
        redirectUrl.searchParams.set('next', pub(appPath) + (appPath.startsWith('/dashboard') ? request.nextUrl.search : ''));
        return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(redirectUrl);
    }
    return supabaseResponse;
}
}),
"[project]/src/lib/supabase/portal.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

// Every non-candidate portal gets its own independent Supabase Auth session,
// scoped by cookie name (see client.ts/server.ts's `portal` param) — so being
// authenticated in one portal never grants or implies access in another. The
// candidate portal deliberately keeps the default/unscoped cookie (no entry
// here), so no real candidate is forced to re-log-in by this change. See
// src/lib/auth/switch-role.ts's own comment for the spec this implements
// ("Partners Master Build Script §A1.2.1" — separate sessions, explicit
// re-auth, persistent context banner).
__turbopack_context__.s([
    "PORTAL_APP_SUBROUTES",
    ()=>PORTAL_APP_SUBROUTES,
    "PORTAL_COOKIE_NAMES",
    ()=>PORTAL_COOKIE_NAMES,
    "PORTAL_PATH_PREFIXES",
    ()=>PORTAL_PATH_PREFIXES,
    "PROTECTED_APP_PATH_PREFIXES",
    ()=>PROTECTED_APP_PATH_PREFIXES,
    "pathStartsWith",
    ()=>pathStartsWith,
    "portalForPath",
    ()=>portalForPath
]);
const PORTAL_COOKIE_NAMES = {
    recruiter: 'sb-recruiter-auth-token',
    coach: 'sb-coach-auth-token',
    talent: 'sb-talent-auth-token',
    employer: 'sb-employer-auth-token',
    nen: 'sb-nen-employer-auth-token',
    eqoveriq: 'sb-eqoveriq-auth-token',
    admin: 'sb-admin-auth-token',
    // College and workforce org portals (/highered/<slug>, /workforce/<slug>,
    // served from /i): staff, member companies and NextChapter admins.
    // Members (alumni, participants) keep their candidate session there.
    org: 'sb-org-auth-token'
};
const PORTAL_PATH_PREFIXES = [
    [
        '/support/coach',
        'coach'
    ],
    [
        '/support/admin',
        'admin'
    ],
    [
        '/recruiters',
        'recruiter'
    ],
    [
        '/talent',
        'talent'
    ],
    [
        '/employer',
        'employer'
    ],
    [
        '/noexperience/employers',
        'nen'
    ],
    [
        '/eqoveriq/contributors',
        'eqoveriq'
    ],
    [
        '/highered',
        'org'
    ],
    [
        '/workforce',
        'org'
    ],
    [
        '/i',
        'org'
    ]
];
function pathStartsWith(pathname, prefix) {
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
function portalForPath(pathname) {
    return PORTAL_PATH_PREFIXES.find(([prefix])=>pathStartsWith(pathname, prefix))?.[1];
}
const PORTAL_APP_SUBROUTES = {
    talent: [
        '/talent/dashboard',
        '/talent/roles',
        '/talent/candidates',
        '/talent/messages',
        '/talent/saved',
        '/talent/analytics',
        '/talent/job-board',
        '/talent/team',
        '/talent/settings'
    ]
};
const PROTECTED_APP_PATH_PREFIXES = [
    '/dashboard',
    ...PORTAL_APP_SUBROUTES.talent,
    '/noexperience/employers',
    '/eqoveriq/contributors',
    '/recruiters',
    '/support/coach',
    '/employer',
    '/support/admin'
];
}),
"[project]/src/proxy.ts [middleware] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "ADMIN_HOST",
    ()=>ADMIN_HOST,
    "config",
    ()=>config,
    "proxy",
    ()=>proxy
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/server.js [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$ai$2d$crawlers$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/http/ai-crawlers.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$trailing$2d$punctuation$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/http/trailing-punctuation.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$truncated$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/http/truncated-top-level.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$org$2d$portal$2d$path$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/http/org-portal-path.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/supabase/middleware.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/supabase/portal.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/app-top-level.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/portal-hosts.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$organizations$2f$front$2d$door$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/organizations/front-door.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$paused$2d$pages$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/paused-pages.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$home$2d$ab$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/home-ab.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$portal$2d$job$2d$redirect$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/jobs/portal-job-redirect.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/auth/member-marker.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$fit$2d$job$2d$cookie$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/jobs/fit-job-cookie.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/supabase/cookie-options.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/org-hosts.ts [middleware] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$regions$2f$board$2d$domain$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/regions/board-domain.ts [middleware] (ecmascript)");
;
;
;
;
;
;
;
;
;
;
;
;
;
;
;
;
;
;
const ADMIN_HOST = 'admin.launchyournextchapter.com';
const MAIN_HOSTS = new Set([
    'launchyournextchapter.com',
    'www.launchyournextchapter.com'
]);
async function proxy(request, event) {
    const host = request.headers.get('host') ?? '';
    const { pathname } = request.nextUrl;
    // An organization's job board on its own address (jobs.liveinlou.com; src/lib/regions/board-domain.ts): "/" is the board, in the
    // organization's branding; any other page address goes back to "/". Assets, API routes and analytics pass through. Every host that
    // is ours is excluded by isBoardHost, so nothing changes for the main site, the portals or the customer subdomains.
    if ((0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$regions$2f$board$2d$domain$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["isBoardHost"])(host)) {
        if (/^\/(_next|api|ingest|monitoring)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname)) return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].next();
        if (pathname !== '/') {
            const url = request.nextUrl.clone();
            url.pathname = '/';
            url.search = '';
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(url, 307);
        }
        const url = request.nextUrl.clone();
        url.pathname = `/org-board/${encodeURIComponent((0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$regions$2f$board$2d$domain$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["bareHost"])(host))}`;
        return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].rewrite(url, {
            headers: {
                'Vercel-CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400'
            }
        });
    }
    // AI visibility: note which named AI crawlers read which pages (src/lib/http/ai-crawlers.ts). Fire and forget, main
    // site only, and never on the tracking route itself.
    if (request.method === 'GET' && MAIN_HOSTS.has(host) && !pathname.startsWith('/api/') && process.env.CRON_SECRET) {
        const crawler = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$ai$2d$crawlers$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["matchAiCrawler"])(request.headers.get('user-agent'));
        // Sampled: search and training crawlers 1 in AI_CRAWLER_SAMPLE, each logged hit standing for that many.
        const weight = crawler ? (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$ai$2d$crawlers$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["crawlerSampleWeight"])(crawler, Math.random()) : 0;
        if (crawler && weight > 0) {
            event.waitUntil(fetch(`${request.nextUrl.origin}/api/track/ai-crawler`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${process.env.CRON_SECRET}`
                },
                body: JSON.stringify({
                    bot: crawler.bot,
                    path: pathname,
                    weight
                })
            }).catch(()=>{}));
        }
    }
    // Emergency brake for the heavy public SEO pages (2026-10-26). Their big aggregate queries exhausted the database
    // connection pool and made /jobs time out. With PAUSE_HEAVY_PAGES=1 they answer 503 + Retry-After instantly and never
    // touch the database, so crawlers back off. Remove the env var and redeploy to switch them back on.
    if (MAIN_HOSTS.has(host) && (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$paused$2d$pages$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["pausedPrefixes"])().some((p)=>pathname === p || pathname.startsWith(p + '/'))) {
        return new __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"]('These pages are temporarily unavailable. Please try again later.', {
            status: 503,
            headers: {
                'Retry-After': '86400',
                'Cache-Control': 'no-store',
                'Content-Type': 'text/plain; charset=utf-8'
            }
        });
    }
    // /Employers, /Jobs and the like (typed or bookmarked with a capital) 404 because route folders are lowercase. Only the
    // first segment is lowercased, and only when the lowercase form is a real top-level route, so case-sensitive tokens
    // deeper in a path (/ref/<token>) are never touched.
    if (MAIN_HOSTS.has(host) && (request.method === 'GET' || request.method === 'HEAD')) {
        const first = pathname.split('/')[1] ?? '';
        if (first && first !== first.toLowerCase() && __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["APP_TOP_LEVEL"].has(first.toLowerCase())) {
            const url = request.nextUrl.clone();
            url.pathname = `/${first.toLowerCase()}${pathname.slice(first.length + 1)}`;
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(url, 308);
        }
    }
    // /after-a-layoff. and the like: a link copied out of a sentence with its full stop, comma or closing bracket. No route
    // ends in punctuation, so send it to the address without it (404 alert, 2026-11-05). A top-level address cut off where a
    // line wrapped (/economic-) goes to the one route it starts (src/lib/http/truncated-top-level.ts).
    if (MAIN_HOSTS.has(host) && (request.method === 'GET' || request.method === 'HEAD')) {
        const clean = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$trailing$2d$punctuation$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["stripTrailingPunctuation"])(pathname) ?? (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$truncated$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["completeTruncatedTopLevel"])(pathname);
        if (clean) {
            const url = request.nextUrl.clone();
            url.pathname = clean;
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(url, 308);
        }
    }
    // A college or workforce portal address (/<slug>/hub/...) typed on the main site: to /i/<slug>/..., which moves to the
    // org's own host (src/lib/http/org-portal-path.ts).
    if (MAIN_HOSTS.has(host) && (request.method === 'GET' || request.method === 'HEAD')) {
        const portalPath = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$http$2f$org$2d$portal$2d$path$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgPortalPathOnMainSite"])(pathname);
        if (portalPath) {
            const url = request.nextUrl.clone();
            url.pathname = portalPath;
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(url, 307);
        }
    }
    // A stale bookmark or link to /support/admin/** on the main domain now
    // bounces to the isolated subdomain instead of rendering there directly.
    if (MAIN_HOSTS.has(host) && pathname.startsWith('/support/admin')) {
        const url = request.nextUrl.clone();
        url.protocol = 'https';
        url.hostname = ADMIN_HOST;
        url.port = '';
        return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(url, 308);
    }
    // The admin subdomain's own root has nothing to render — send it to the
    // actual admin homepage.
    if (host === ADMIN_HOST && pathname === '/') {
        const url = request.nextUrl.clone();
        url.pathname = '/support/admin';
        return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(url, 308);
    }
    // <slug>.<site> is a customer's front door (src/lib/organizations/front-door.ts).
    if (__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$organizations$2f$front$2d$door$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["CUSTOMER_SUBDOMAINS_ON"]) {
        const customer = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$organizations$2f$front$2d$door$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["customerSlugForHost"])(host);
        if (customer && !/^\/(_next|api|auth|ingest)(\/|$)/.test(pathname) && !/\.[a-z0-9]+$/i.test(pathname)) {
            const url = request.nextUrl.clone();
            url.pathname = `/p/${customer}`;
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].rewrite(url);
        }
    }
    if (__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["ORG_SUBDOMAINS_ON"]) {
        const orgRoute = routeOrgHosts(request, host, pathname);
        if (orgRoute) return orgRoute;
    }
    if (host.startsWith(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["LEGACY_EMPLOYER_HOST_PREFIX"]) && (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostOn"])('employer')) {
        return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalOrigin"])('employer')}${pathname}${request.nextUrl.search}`, 308);
    }
    const portalHost = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostFor"])(host);
    if (portalHost && (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostOn"])(portalHost)) {
        const res = await routePortalHost(request, portalHost, pathname);
        // The member's session lives on this host only; leave a marker the main site can read (src/lib/auth/member-marker.ts).
        return portalHost === 'candidate' ? markMember(res, request) : res;
    }
    if (!portalHost && !(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgKindForHost"])(host) && host !== ADMIN_HOST) {
        // Main site: a signed-in member on a public job page or the public job search goes to the same thing in the portal (src/lib/jobs/portal-job-redirect.ts).
        if ((request.method === 'GET' || request.method === 'HEAD') && request.nextUrl.searchParams.get('stay') !== '1') {
            const { session, marker } = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["memberStatus"])(request.cookies.getAll());
            const inPortal = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$portal$2d$job$2d$redirect$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalJobPath"])(pathname, session || marker, request.nextUrl.search);
            if (inPortal) {
                // Straight to the candidate host when it is on (no stop at the main site's own /dashboard redirect).
                const host = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["hostForAppPath"])(inPortal.split('?')[0]);
                return markMember(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(host ? `${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalOrigin"])(host)}${inPortal}` : new URL(inPortal, request.url), 307), request);
            }
        }
        // A new member's confirmation link: on to the candidate host, before the token is used, so the session is made there.
        if ((0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["confirmsOnCandidateHost"])(pathname, request.nextUrl.searchParams)) {
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalOrigin"])('candidate')}${pathname}${request.nextUrl.search}`, 307);
        }
        // Main site: a portal that has its own host now lives there.
        const moved = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["hostForAppPath"])(pathname);
        if (moved) return rememberFitJob(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalOrigin"])(moved)}${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["publicPathFor"])(moved, pathname)}${request.nextUrl.search}`, 307), request, pathname);
        // The employer portal's own addresses typed on the main site (no page there).
        if ((0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalHostOn"])('employer') && /^\/(hiring|growth|learning)(\/|$)/.test(pathname)) {
            return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["portalOrigin"])('employer')}${pathname}${request.nextUrl.search}`, 307);
        }
    }
    // (localhost too, so the test can be tried on a dev server; production never receives that host.)
    if ((MAIN_HOSTS.has(host) || /^localhost(:\d+)?$/.test(host)) && pathname === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
        return serveHomepageTest(request);
    }
    return markMember(await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request), request);
}
// "Check my fit" from a public job page lands on the main site's /onboarding/desire, which moves to the candidate host: keep the job on the
// whole site's domain, so a duplicate-account stop later in onboarding can log the member back into it (src/lib/jobs/fit-job-cookie.ts).
function rememberFitJob(response, request, pathname) {
    const job = pathname === '/onboarding/desire' ? (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$fit$2d$job$2d$cookie$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["fitJobFromSearch"])(request.nextUrl.search) : null;
    if (job) response.cookies.set(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$fit$2d$job$2d$cookie$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["FIT_JOB_COOKIE"], job, {
        domain: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["markerDomain"])(("TURBOPACK compile-time value", "https://launchyournextchapter.com")),
        path: '/',
        maxAge: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$jobs$2f$fit$2d$job$2d$cookie$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["FIT_JOB_MAX_AGE_SECONDS"],
        sameSite: 'lax',
        secure: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["SERVER_COOKIES_SECURE"],
        httpOnly: true
    });
    return response;
}
// A member's browser gets the marker once their session is seen (not for partner portal sessions, not when it is already set).
function markMember(response, request) {
    const { session, marker } = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["memberStatus"])(request.cookies.getAll());
    if (session && !marker) {
        response.cookies.set(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["MEMBER_MARKER_COOKIE"], '1', {
            domain: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["markerDomain"])(("TURBOPACK compile-time value", "https://launchyournextchapter.com")),
            path: '/',
            maxAge: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2f$member$2d$marker$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["MEMBER_MARKER_MAX_AGE_SECONDS"],
            sameSite: 'lax',
            secure: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["SERVER_COOKIES_SECURE"],
            httpOnly: true
        });
    }
    return response;
}
// The homepage test (src/lib/home-ab.ts): which cached homepage this visitor gets at "/". The variant is a rewrite, so the
// address and the cache stay as they are. Anyone who is not clearly a signed-out person's browser gets the control, untouched.
async function serveHomepageTest(request) {
    const hasSession = request.cookies.getAll().some((c)=>c.name.startsWith('sb-') && c.name.includes('auth-token'));
    const { variant, assign } = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$home$2d$ab$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["decideHomeVariant"])({
        cookie: request.cookies.get(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$home$2d$ab$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["HOME_AB_COOKIE"])?.value,
        userAgent: request.headers.get('user-agent'),
        hasSession,
        random: ()=>crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
    });
    let response;
    if (variant === 'b') {
        const url = request.nextUrl.clone();
        url.pathname = __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$home$2d$ab$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["HOME_AB_VARIANT_PATH"];
        response = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
            rewriteTo: url
        });
    } else {
        response = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request);
    }
    if (assign) {
        response.cookies.set(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$home$2d$ab$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["HOME_AB_COOKIE"], variant, {
            path: '/',
            maxAge: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$home$2d$ab$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["HOME_AB_MAX_AGE_SECONDS"],
            sameSite: 'lax',
            secure: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$cookie$2d$options$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["SERVER_COOKIES_SECURE"],
            httpOnly: true
        });
    }
    return response;
}
// College and workforce portals on their own hosts (src/lib/org-hosts.ts).
/** Demo pages that live on the main site (src/app/demo/<name>), not on the workforce host. */ const MAIN_SITE_DEMOS = new Set([
    '/demo/louisville-talent'
]);
function routeOrgHosts(request, host, pathname) {
    const kind = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgKindForHost"])(host);
    const search = request.nextUrl.search;
    if (!kind) {
        // Main site: the old portal addresses move to their own host.
        const m = pathname.match(/^\/(workforce|highered)(\/.*)?$/);
        if (m) return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgOrigin"])(m[1])}${m[2] ?? '/'}${search}`, 308);
        // /demo on the main site has no page of its own (404 alerts 2026-11-19): it is the workforce demo, like /demo/workforce.
        // Any other /demo/<name> (a typed guess) lands on the same page rather than a 404: the demo picker, where a prospect builds or
        // opens their region's demo. The main site's own demo pages (MAIN_SITE_DEMOS) are served here: /demo/louisville-talent was a 404
        // on 2026-12-19 only because it was not deployed yet, and the redirect then sent the shipped page away too (2026-12-20).
        if (MAIN_SITE_DEMOS.has(pathname)) return null;
        if (pathname === '/demo' || pathname.startsWith('/demo/')) return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["orgOrigin"])('workforce')}/demo${search}`, 308);
        return null // /i/<slug>/... moves in its layout, which knows the org's kind
        ;
    }
    // On a portal host.
    if (pathname === '/') return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(new URL('/login', request.url), 307);
    const passthrough = /^\/(_next|api|auth|ingest|i)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname);
    if (passthrough) return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
        portal: 'org'
    });
    const rewrite = (to)=>{
        const url = request.nextUrl.clone();
        url.pathname = to;
        return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
            portal: 'org',
            rewriteTo: url
        });
    };
    // Main-site app pages (the dashboard, other portals) belong on the main host.
    if ([
        '/onboarding',
        ...__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["PROTECTED_APP_PATH_PREFIXES"]
    ].some((p)=>(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$portal$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["pathStartsWith"])(pathname, p))) return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["mainOrigin"])()}${pathname}${search}`, 307);
    if (pathname === '/login') return rewrite('/i/login');
    if (pathname === '/demo' && kind === 'workforce') return rewrite('/demo/workforce');
    // /<slug>/<segment>: job-seeker pages (join, sign-up, unsubscribe) live on
    // the main site; everything else is the portal app.
    const segment = pathname.split('/')[2];
    if (segment && __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["MAIN_SITE_SEGMENTS"].has(segment)) return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["mainOrigin"])()}/i${pathname}${search}`, 308);
    return rewrite(`/i${pathname}`);
}
const config = {
    // The proxy runs before the CDN cache, so every request it matches is a billed function run even when the page itself is
    // served from cache (24.5M runs against 20.5M requests, Dec 3-17 2026). The public page families below (SKIP) are left out
    // when the visitor needs nothing from it: on the main site, no sign-in or member cookie (session refresh, the member's
    // redirect to the portal), not a named AI crawler (the crawler log) and a clean lowercase address (the capital-letter and
    // trailing-punctuation fixes). Anything else, and every other host, still runs it. Families the PAUSE_HEAVY_PAGES brake covers
    // (places, industries, functions, topics, conferences, associations) are not in SKIP, so the brake still works.
    // Next reads this object at build time, so the patterns are written out; src/test/proxy-matcher.test.ts keeps them in step
    // with src/lib/http/ai-crawlers.ts and checks who runs the proxy.
    matcher: [
        // Static assets and public text/data files never need a session refresh
        // (sitemap.xml, robots.txt, llms.txt, ads/verification .txt, feed.xml,
        // guide PDFs, fonts). None of them sit behind auth. SKIP addresses are matched by the entries after this one.
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|pdf|xml|txt|json|woff2|zip)$|(?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9]/?$).*)',
        // SKIP with a member's session or marker cookie (sb-*-auth-token, nc_member).
        {
            source: '/:path((?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9])',
            has: [
                {
                    type: 'header',
                    key: 'cookie',
                    value: '.*(?:sb-[^=;]*auth-token|nc_member)[^=;]*=.*'
                }
            ]
        },
        // SKIP read by a named AI crawler (matchAiCrawler), case-insensitive.
        {
            source: '/:path((?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9])',
            has: [
                {
                    type: 'header',
                    key: 'user-agent',
                    value: '.*(?:[gG][pP][tT][bB][oO][tT]|[oO][aA][iI]-[sS][eE][aA][rR][cC][hH][bB][oO][tT]|[cC][hH][aA][tT][gG][pP][tT]-[uU][sS][eE][rR]|[cC][lL][aA][uU][dD][eE][bB][oO][tT]|[cC][lL][aA][uU][dD][eE]-[sS][eE][aA][rR][cC][hH][bB][oO][tT]|[cC][lL][aA][uU][dD][eE]-[uU][sS][eE][rR]|[aA][nN][tT][hH][rR][oO][pP][iI][cC]-[aA][iI]|[pP][eE][rR][pP][lL][eE][xX][iI][tT][yY][bB][oO][tT]|[pP][eE][rR][pP][lL][eE][xX][iI][tT][yY]-[uU][sS][eE][rR]|[gG][oO][oO][gG][lL][eE]-[eE][xX][tT][eE][nN][dD][eE][dD]|[gG][oO][oO][gG][lL][eE]-[nN][oO][tT][eE][bB][oO][oO][kK][lL][mM]|[mM][eE][tT][aA]-[eE][xX][tT][eE][rR][nN][aA][lL][aA][gG][eE][nN][tT]|[mM][eE][tT][aA]-[eE][xX][tT][eE][rR][nN][aA][lL][fF][eE][tT][cC][hH][eE][rR]|[mM][iI][sS][tT][rR][aA][lL][aA][iI]-[uU][sS][eE][rR]|[dD][uU][cC][kK][aA][sS][sS][iI][sS][tT][bB][oO][tT]|[aA][pP][pP][lL][eE][bB][oO][tT]-[eE][xX][tT][eE][nN][dD][eE][dD]|[aA][mM][aA][zZ][oO][nN][bB][oO][tT]|[cC][cC][bB][oO][tT]|[bB][yY][tT][eE][sS][pP][iI][dD][eE][rR]|[cC][oO][hH][eE][rR][eE]-[aA][iI]|[yY][oO][uU][bB][oO][tT]|[gG][rR][oO][kK]).*'
                }
            ]
        },
        // SKIP on any host but the main site (portal, college and customer hosts route every path here).
        {
            source: '/:path((?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9])',
            missing: [
                {
                    type: 'host',
                    value: '(?:www\\.)?launchyournextchapter\\.com'
                }
            ]
        }
    ]
};
// Recruiter, coach, organization and candidate portals on their own hosts
// (src/lib/portal-hosts.ts).
function routePortalHost(request, h, pathname) {
    const search = request.nextUrl.search;
    const toMain = ()=>__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$middleware$5d$__$28$ecmascript$29$__["NextResponse"].redirect(`${(0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$org$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["mainOrigin"])()}${pathname}${search}`, 307);
    const rewrite = (to, portal)=>{
        const url = request.nextUrl.clone();
        url.pathname = to;
        return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
            portal,
            rewriteTo: url
        });
    };
    const cfg = __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["HOSTS"][h];
    // Shared plumbing, and app paths already in their own form (in-app links).
    if (/^\/(_next|api|ingest)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname) || pathname.startsWith('/auth/callback')) {
        return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
            portal: cfg.mounts[0]?.cookie
        });
    }
    if (h === 'candidate' && __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["CANDIDATE_ORG_PAGES"].test(pathname)) return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request);
    const asApp = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["cookieForAppPath"])(h, pathname);
    if (asApp !== undefined || cfg.mounts.some((m)=>m.path === pathname || pathname.startsWith(`${m.path}/`))) return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
        portal: asApp
    });
    if (pathname === '/') return rewrite(cfg.home, cfg.mounts[0]?.cookie);
    const top = pathname.split('/')[1] ?? '';
    const rootMounted = cfg.mounts.some((m)=>m.at === '');
    // A main-site page opened here (a link to /pricing from a portal).
    if (rootMounted && !__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["PORTAL_ROOT_PAGES"][cfg.mounts[0].path]?.has(top) && __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$app$2d$top$2d$level$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["APP_TOP_LEVEL"].has(top)) return toMain();
    const app = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$portal$2d$hosts$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["appPathFor"])(h, pathname);
    if (!app) return toMain();
    if (app.path === pathname) return (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$supabase$2f$middleware$2e$ts__$5b$middleware$5d$__$28$ecmascript$29$__["updateSession"])(request, {
        portal: app.cookie
    });
    return rewrite(app.path, app.cookie);
}
}),
];

//# sourceMappingURL=%5Broot-of-the-server%5D__09j_xv5c9-j-3._.js.map