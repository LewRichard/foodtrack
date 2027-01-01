# Community (friends, posts, comments, likes, chat)

The **Community** tab lets signed-in people pick a username, add friends, share posts (text + one
photo, optionally with today's calorie totals), like and comment, and chat with friends.

## Setup (once)

1. Accounts must already work (see `docs/DATABASE.md`).
2. Supabase → **SQL Editor** → **New query** → paste all of `supabase/community.sql` → **Run**.
   It creates the tables, the privacy rules, the private `post-images` storage bucket and turns on
   live updates for chat. Running it again is safe.
3. Redeploy the app (Render does this on every push). Nothing to add to the environment.

## Who sees what

Enforced by the database's row level security, not just the app:

| | Who can see it |
|---|---|
| Post marked **Friends** (default) | The author and their friends |
| Post marked **Public** | Every signed-in user (Explore) |
| Photos | Stored in a private bucket; only people who can see the post get a link (valid 1 hour) |
| Likes, comments | People who can see the post |
| Messages | Only the two people in the conversation; only friends can message each other |
| Profile photo | Public link (like most apps), stored in the `avatars` bucket; only the owner can change it |
| Diary, goals, weight | Never shared. Only what someone posts is visible |

Blocking someone ends the friendship and hides each other's posts, comments and messages.

## Moderation (required by the App Store for user-generated content)

The app has the pieces Apple asks for (guideline 1.2): people must accept the community rules
before joining, can **report** posts, comments and people, and can **block** anyone.

Reports go to the `reports` table. Check it regularly (Apple expects action within 24 hours):

1. Supabase → **Table Editor** → `reports` (newest first). `target_type` + `target_id` say what was
   reported.
2. To remove a post: Table Editor → `posts` → find the `id` → delete the row (likes and comments go
   with it). Same for `comments`.
3. To ban someone: **Authentication** → **Users** → find them → **Delete user** (removes their
   profile, posts, comments and messages).

## Limits

- Profile photos are cropped to a 320 px square JPEG (bucket limit 1 MB). People set them in
  Community → Friends → Edit profile, or from the Profile tab.
- Post text up to 2000 characters, comments 1000, messages 2000. One photo per post, resized to
  1280 px JPEG before upload (bucket limit 3 MB). Supabase's free plan includes 1 GB of storage.
- Chat updates live while the app is open.

## Notifications

People turn them on with the 🔔 button in the Community tab. They get a notification for new
messages, friend requests, accepted requests, and likes and comments on their posts, in their
app language. They use the same web push setup as meal reminders (`docs/REMINDERS.md`: VAPID keys
and `SUPABASE_SERVICE_ROLE_KEY` on the server); no cron job is needed.

How it works: after an action the app calls `POST /api/community/notify` with what it did. The
server looks the event up with the service key and only notifies if it really exists, was done by
the caller in the last 10 minutes, and the other person has notifications on and hasn't blocked
them. Each event is sent once. While the app is open in front of the person there's no banner;
the Community badge updates instead.

Works on Android and desktop browsers, and on iPhone when FoodTrack is added to the Home Screen
(iOS 16.4+). The native iPhone app would need Apple Push Notification service (APNs) set up
first; until then it shows the red badge on the Community tab.

## Streak leaderboard

Community → **Ranks** (Xếp hạng) shows how many days in a row people have logged a meal.

- **Friends:** you and your friends, always visible to each other.
- **Everyone:** the top 50 among people who turned on "Show me on the global board" (off by default).
- The app publishes your own streak to the `streaks` table whenever your diary changes. A streak whose last
  logged day is before yesterday counts as 0. Equal streaks share a place.
- The database only lets people write their own row, and only shows a row to its owner, their friends, or
  everyone if it's public, never to someone blocked.

After updating the app, run `supabase/community.sql` again so the `streaks` table exists.

## Seen ticks in chat

Messages you send show a light tick (sent) that turns into a bold green double tick once your
friend opens the chat, and the last one says "Seen 9:41". Inside a chat this works with no setup.
For the ticks in the chat list, run `supabase/chat-seen.sql` once in Supabase → SQL Editor
(it's also part of `community.sql`).

## Photos in chat

Friends can send each other photos in chat (with or without text). Photos go to a private
`chat-images` bucket that only the sender and the recipient can open. Run
`supabase/chat-photos.sql` once in Supabase → SQL Editor to turn it on (it's also part of
`community.sql`). Until then, text chat keeps working and sending a photo shows an error.

## Sharing food in chat

From the Diary, the send icon on a meal (or the send button when editing one item) shares it with
a friend. They get a card with calories and macros and can add it to today's diary or save it as a
combo. Only the food is sent: names, portions, nutrition and an optional small photo, never dates
or other diary data. Run `supabase/chat-share.sql` once (it also contains chat-photos.sql and
chat-seen.sql, so it's the only chat file you need).

## Weekly race (XP)

The Leaderboard opens on **Race**: friends run along a track by the XP they earned this week (Monday to Sunday).
XP is worked out on each device from the diary (`src/lib/game.ts`): 10 per meal logged, +5 for a meal with a health
score of 8+, +20 for reaching the protein goal, +20 for calories within 90–110% of the goal, +10 for 8 glasses of water and
+15 when breakfast, lunch and dinner are all logged (the daily chest, also worth 20 coins).

The app publishes `week_xp` and `week_start` next to the streak in `public.streaks`, so the existing policies decide who
can see it. Run **`supabase/game.sql`** once in the SQL Editor to add the two columns. Until then the streak boards keep
working and the Race tab says the update is needed.

Levels, coins, Bino's growth stages and outfits are all on the device: levels and coins come from the diary, and the coins
spent on outfits are stored with the rest of the app state.

### Daily challenges

Bino sets three challenges a day (`src/lib/challenges.ts`): one easy (+10 XP), one medium (+20 XP) and
one hard (+30 XP), the same for everyone on a given date. They're scored from the diary, so they need no
extra taps and work on every device. Finishing all three adds 15 coins. Challenge XP counts towards levels
and the weekly race like any other XP. "Stay under" challenges (sugar, sodium) are only judged once two
main meals are logged, so an empty morning doesn't count as a win.

## Invite links (add a friend in one tap)

Community → Friends → **Invite friends** gives each person a link like `foodtrack.fit/add/k3x9p2qa`.
Sharing it is their consent: whoever opens it while signed in becomes their friend straight away
(a pending request between the two turns into a friendship; blocked pairs can't). "Make a new link"
replaces the code so old links stop working. The owner gets a push: "X joined you as a friend through your link".

Opening a link before signing up shows "X invited you to FoodTrack" on the front page; the code is kept on
the device through sign-up, and once the person has a Community profile the friendship is made.

Run **`supabase/invites.sql`** once in the SQL Editor (after `community.sql`). It adds the `invites` table and
the `my_invite_code`, `reset_invite_code`, `invite_owner` (readable signed out: name and photo only) and
`accept_invite` functions.

## Profile pages and bios

Tapping a name or photo in the feed, in Friends or in search results opens that person's page: photo,
name, bio, when they joined, their streak (when they've made it public or we're friends), how many
friends they have and how many of their posts I can see, the right button for how we're connected (Add
friend, Requested, Accept/Decline, Friends + Message, or Edit profile on my own page), their posts, and
Report/Block in the ⋯ menu. People who blocked each other see nothing.

Bios (up to 160 characters) are edited in Community → Edit profile. Run **`supabase/profile-page.sql`**
once (after `community.sql`): it adds `profiles.bio` and the `profile_card(target)` function. Until then the
app keeps working without bios.

## Meal moments

A strip of round photos at the top of the feed, like stories but for meals. Tap **+** (or "Send to
friends" on the screen after a scan) to share a photo of what you're eating, with a caption and
optionally one of today's meals as a tag (name and kcal). Friends watch them full screen: tap to move,
hold to pause, pull down to close, send a quick emoji (😋 ❤️ 🔥 👏 💪 😮) or reply, which lands in the
chat with the photo. The author sees who watched and what they sent, gets a notification for reactions,
and can delete a moment any time. Posting a moment notifies every friend ("📸 An shared a meal moment",
with the caption or the food); tapping it opens that moment. Each friend hears at most once every two
hours from the same person. Only friends can see moments, and they disappear after 48 hours.

Run **`supabase/moments.sql`** once (after `community.sql`). Expired moments are hidden straight
away; their rows and photos are removed by the scheduled reminders job (and by the author's app).
