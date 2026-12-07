# D1 Bills Setup

Bills now use the proposal schema in Cloudflare D1. The old row index, formal bill number,
proposed action, and scheduled session fields are no longer part of the primary model.

## Binding

Nuxt server routes expect a Cloudflare D1 binding named:

```text
DB
```

Configure the binding in `wrangler.toml` for the Cloudflare Worker.

## Migration

The fresh D1 schema lives in one migration:

```text
migrations/0001_create_bills.sql
```

The previous migration history was discarded. Start with an empty local D1 state before applying
this file; old data is not migrated. On a checkout with an old local database, reset only the local
D1 state and reapply the new baseline:

```sh
rm -rf .wrangler/state/v3/d1
pnpm exec wrangler d1 migrations apply DB --local --persist-to .wrangler/state
```

It creates:

- `committees`
- `users`
- `user_committees`
- `auth_login_tokens`
- `sessions`
- `meetings`
- `proposals`
- `proposal_meetings`
- `proposal_attachments`
- `attachment_files`
- `proposal_cosponsors`
- `meeting_agenda_entries`
- `meeting_proposal_decisions`

## Main Rules

- A proposal has no draft status. Once created, it is a submitted proposal without a meeting.
- Proposal types are `discussion` (討論案), `report` (報告案), and `election` (選舉案).
  Create requests without a type default to `discussion`. The type cannot be changed after
  submission.
- The secretariat assigns or clears its meeting later in the admin's `議案排案` tab. The meeting must match the proposal's session and committee.
- Meetings and proposals reference `sessions.id`; the id is the existing numeric term code such as `271`.
- `POST /api/sessions` does not accept manual fields. It starts at `252` and appends the next session.
- Meetings have no proposal deadline. Proposals can be submitted up to the meeting day; assigning
  a proposal to a meeting is what closes it.
- Meeting times are entered as a date plus `HH:mm` in 24-hour time and displayed in 24-hour time.
- Meeting locations are optional plain text stored on `meetings.location`.
- A meeting's optional online meeting link is stored on `meetings.online_meeting_url` (empty when
  unset). It must be an http(s) URL. Public meeting reads only expose `hasOnlineMeeting`; the link
  itself comes from `GET /api/meetings/online-links`, which requires a login, so the meeting page
  shows it only to logged-in users.
- User committee membership is stored in `user_committees`; the API still uses `committeeIds` arrays.
- Attachments are separate records with a required display name and either a URL or an uploaded
  file. Uploaded files are stored in the R2 bucket `parliament-bills` (binding `BUCKET`) under
  `attachments/<key>`; `attachment_files` holds their name, type and size.
- Each row in `proposal_cosponsors` is a completed signature. The system has no invitation state.
- Legislators can cosign any other proposer's unscheduled discussion or election proposal,
  regardless of committee or session. Reports cannot be cosigned. Assigning a meeting closes
  cosigning; clearing it reopens cosigning for eligible proposals.

## Local Auth Login

Secretariat routes use passwordless magic-link login. Set these values in `.dev.vars` for local development, and enable the auth bypass
so you can log in without Resend:

```dotenv
AUTH_SECRET=replace-with-a-long-local-secret
AUTH_BYPASS=true
AUTH_BYPASS_ADMIN_EMAIL=test@test.test
```

After starting the local Nuxt server, open:

```text
/login
```

Enter this value in the email field:

```text
admin
```

When `AUTH_BYPASS=true`, the server creates or updates a local `secretariat_admin` user for
`AUTH_BYPASS_ADMIN_EMAIL` and prints a one-time login link to the server terminal:

```text
[auth] Bypass admin login link: http://localhost:3000/login/verify?token=...
```

Open that link in the browser and press the login button. The page POSTs the token to
`/api/secretariat/auth/verify`, which sets the local `secretariat_session` cookie, and then
continues to the requested page. Opening the link alone does not use up the token, so mail link
scanners cannot consume it. The bypass only works when the request host is `localhost`,
`127.0.0.1`, or `[::1]`. Keep `AUTH_BYPASS=false` outside local development anyway.

Login requests are limited per user: a new link is issued at most once every 60 seconds and five
times per hour. Requests over the limit get the same generic response and no email. Login tokens
that expired more than an hour ago are deleted on the next login request.

Every authenticated API request checks the `users` row behind the session cookie. Deleting a user,
changing their email, or changing their role takes effect on their next request.

Write requests to `/api/*` must come from the site's own host. The server rejects a request when its
`Sec-Fetch-Site` header is present and is neither `same-origin` nor `none`, or when its `Origin`
header is present and names another host. Requests without these headers, such as `curl` calls,
carry no cookies from another site and are checked only by the normal session rules.

## API

Reference data:

- `GET /api/committees`
- `POST /api/committees`
- `PUT /api/committees/:id`
- `DELETE /api/committees/:id`
- `GET /api/users`
- `POST /api/users`
- `POST /api/users/bulk`
- `PUT /api/users/:id`
- `DELETE /api/users/:id`
- `GET /api/sessions`
- `POST /api/sessions`
- `GET /api/meetings`
- `GET /api/meetings/online-links` (logged-in legislators and secretariat admins)
- `POST /api/meetings`
- `PUT /api/meetings/:id`
- `DELETE /api/meetings/:id`

Reference data write routes, `GET /api/users`, and the reference data admin UI require a
passwordless secretariat admin session. Login emails are sent through Resend to addresses in the
`users` table.

All system email uses `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `RESEND_FROM_NAME`.
The default sender is `政大學生議會議案系統 <bill@notify.nccusc.org>` when the sender settings
are omitted.

Proposal reads:

- `GET /api/bills`
- `GET /api/bills?term=271`
- `GET /api/bills?limit=10`
- `GET /api/bills?type=all`
- `GET /api/proposals/:id`
- `GET /api/proposals/signable` (public, unscheduled discussion and election proposals from every session)

Proposal writes:

- `POST /api/bills`
- `PUT /api/proposals/:id` (secretariat only; updates one editable field)
- `DELETE /api/proposals/:id` (secretariat only; permanently deletes the proposal)
- `PUT /api/proposals/:id/meeting`
- `POST /api/proposals/:id/cosponsors` (logged-in legislators only; signs as the caller)

Creating a proposal requires a logged-in legislator or secretariat account. The server always
records the logged-in user as proposer; a client-supplied `proposerId` cannot change it.
Meeting assignments require a secretariat account.
On the proposal detail page, secretariat users can edit one proposal field at a time: `session`,
`committeeId`, `proposedAt`, `subject`, `description`, or `attachments`. `PUT /api/proposals/:id`
accepts `{ field, value }` and returns the updated proposal. A scheduled proposal's session or
committee cannot change until the secretariat clears its meeting assignment. Deleting a proposal
also deletes its attachments and cosponsors through the existing foreign keys.

`POST /api/bills` accepts:

```ts
{
  proposalType?: 'discussion' | 'report' | 'election';
  committeeId: number | null;
  session: number;
  proposedAt?: string;
  subject: string;
  description?: string;
  attachments?: Array<{ name: string; url: string } | { name: string; fileKey: string }>;
}
```

The proposal form sends `proposedAt` as a date selected by the user and displays proposal dates without a time of day. Existing timestamp values remain readable.
Both legislators and secretariat users can select any proposal type. The form defaults to `discussion`.
Attachment rows are optional. Each row requires a name and exactly one of `url` or `fileKey`. A URL
must be HTTP(S); a missing scheme is saved with `https://`. Responses include `file` (key, file
name, content type, size) for uploaded files, whose `url` is the download path `/files/<key>`.

Files are uploaded first, then referenced by key:

- `POST /api/attachments` (logged-in legislators and secretariat) takes `multipart/form-data` with
  a single `file` part and returns `{ key, fileName, contentType, size }`. Files may be up to
  20 MB and must be PDF, doc/docx, xls/xlsx, ppt/pptx, odt/ods/odp, PNG, JPEG, WebP, TXT or CSV.
  The type comes from the extension and must match the file's leading bytes; SVG and HTML are
  never accepted.
- A proposal may attach a `fileKey` that its submitter uploaded within the last day and that no
  proposal uses yet. Editing attachments may also keep the proposal's existing files.
- `GET /files/:key` serves a file only once it is attached to a proposal. PDFs and images open
  inline; other types download. Responses carry `nosniff` and a CSP that blocks scripts.
- Files dropped from a proposal, or belonging to a deleted proposal, are removed from D1 and R2.
  Uploads never attached are swept two days after upload, during later uploads.

The form shows the current proposer from `GET /api/secretariat/session`, which the `auth` middleware
has already loaded.
`POST /api/bills` rejects `cosponsorIds`; each legislator must cosign from `/cosign` themselves.
Cosigning is idempotent, and the UI shows `已連署` after signing. There is no self-service withdrawal.

`PUT /api/proposals/:id/meeting` accepts `{ meetingIds: number[] }`. Use an empty array to clear all assignments. Each meeting must match the proposal's session and committee. The proposal response includes its assigned `meetings` array.

The public query pages follow `/sessions` → `/sessions/:term` → `/sessions/:term/meetings/:id` → `/proposals/:id`. `GET /api/meetings/scheduled` lists only meetings with assigned proposals and includes `proposalCount`; it accepts an optional `session` query. `GET /api/meetings/:id/proposals` returns the proposals assigned to one meeting.

The protected write UI is:

```text
/proposals/new
```

The reference data admin is available only to secretariat accounts:

```text
/admin
```

The admin's `製作會議記錄` tab saves an optional discussion (討論) and a decision (決議) for each
proposal and agenda text item through `GET/PUT /api/meetings/:id/minutes` and downloads a PDF. The
PDF prints `討論：` only when a discussion was recorded, and always prints `決議：`. It embeds a
subset of the CNS11643 `TW-Kai.ttf` 全字庫正楷體 font. Its two static asset parts are reassembled
in the browser before PDF generation. Agenda text items have stable decision keys, so their
discussions and decisions survive reordering and content edits.
