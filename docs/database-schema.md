# Database Schema

The runtime database is Cloudflare D1. `migrations/0001_create_bills.sql` is the baseline schema
for a new, empty database. Apply subsequent migrations in order. Earlier migrations and data are not
supported.

## People and access

- `committees` stores committee names.
- `users` stores people who can propose or cosign, including imported historical people. Email is
  required and unique; historical people without a real address use a unique `.invalid` address.
  `permission_role` is `legislator`, `secretariat_admin` or `agency`. Personal accounts are always
  `legislator` and have no `agency_id`. Every agency signs in with exactly one shared account,
  which carries its `agency_id` and the group email it was assigned; that account is `agency`,
  except the secretariat's, which is the only `secretariat_admin`. Unique indexes enforce one
  account per agency and a single secretariat.
- `agencies` stores agency names, such as the student association and the secretariat. An agency
  and its account are created, renamed and deleted together; the account's name follows the
  agency's. An agency with proposals, and the secretariat, cannot be deleted.
- `users.archived_at` marks an archived account. Removing a legislator or agency archives it: it
  cannot sign in, request a reset link or receive a welcome letter, and its open sessions are
  deleted, but everything it proposed or signed stays. Only an archived account with no proposals
  or signatures can be deleted for good. Referenced accounts are never deleted because
  `proposals.proposer_id` (RESTRICT) and `proposal_cosponsors.user_id` (CASCADE, which would erase
  signatures) cannot be changed without rebuilding `proposals`, whose drop would cascade into every
  child table. The secretariat cannot be archived.
- `user_committees` links users and committees with a composite primary key. Membership is currently
  used by the admin UI, not for authorization. Deleting a committee or user removes its memberships.
- `users` also carries the Better Auth user columns (`email_verified`, `image`) and the password
  lockout state: `failed_login_count` counts consecutive wrong passwords, and ten of them set
  `login_locked_until` 15 minutes ahead.
- `auth_sessions`, `auth_accounts`, `auth_verifications` and `auth_rate_limits` belong to Better
  Auth. A user's password hash lives in their `auth_accounts` row with `provider_id = 'credential'`;
  a user without one has not set a password yet. `auth_verifications` holds welcome and password
  reset links under a hashed identifier, with the user id as `value`. Deleting a user removes their
  sessions and accounts.

## Sessions and proposals

- `sessions.id` is the numeric term code, such as `271`.
- `meetings` belongs to a session and optionally to a committee. Its `meeting_type_name` is a
  historical name snapshot, retained when a committee is renamed or deleted. It has no proposal
  deadline; scheduling a proposal is what closes it.
- `proposals` belongs to a session and has one proposer. The type is
  `discussion`, `report`, or `election`. There is no draft state. `agency_id` records the agency
  of a proposal submitted by an agency account, the secretariat's included; such a proposal shows
  the agency as its proposer and cannot be cosigned. `proposer_name` freezes the name shown when
  the proposal was submitted (the agency's name for an agency proposal), so later renames and
  archiving do not change it. A proposal has no committee of its own: its 付委 committees are those
  of the committee meetings it is scheduled into.
- `proposal_meetings` links a proposal to zero or more meetings. The application requires matching
  sessions on both sides; one proposal may be in 大會 and committee meetings alike. A meeting with
  assigned proposals must be unscheduled before deletion.
- `proposal_attachments` stores a named URL or a named uploaded file (`file_key`), never both. A
  URL can occur only once per proposal, and a file belongs to at most one attachment.
- `attachment_files` describes each file uploaded to R2 under `attachments/<key>`: original name,
  content type, size and uploader. A row no attachment references is a recent upload awaiting
  its proposal, or is about to be removed.
- `proposal_cosponsors` stores one completed signature per proposal and user. `signed_at` records
  self-service signatures and may be null for historical signatures with no known date. Users sign
  themselves; there is no invitation or pending state. `cosponsor_name` freezes the signer's name at signing,
  and an archived legislator cannot sign.

## Agenda and minutes

- `meeting_agenda_entries` holds ordered headings, text, and scheduled proposal references. Text
  entries have stable `decision_key` values and may hold a discussion and a decision. Saving a
  reordered agenda preserves them by key; removing a text entry removes them.
- `meeting_proposal_decisions` stores the discussion and decision per meeting and proposal. They
  remain when a proposal is unscheduled and reappear if it returns to that meeting. Deleting the
  meeting or proposal removes them.
- `meetings.closing_time` stores the optional adjournment time as a local `HH:mm` value for the
  meeting minutes PDF.

Only secretariat admins can read or edit decisions. The public agenda hides proposal entries that
are no longer scheduled for the meeting.
