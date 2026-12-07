# Roadmap

- [x] Security: block / unfriend
- [x] Chat: read receipts with time, unread labels and counts
- [x] Call: incoming ringtone
- [x] Look: profile avatars, dark mode
- [x] Google sign-in, friend request badge
- [x] Notification settings on/off (messages, calls, ringtone, friend requests)
- [x] Per-friend notification mute
- [x] Push notifications when the site is closed
- [x] QR code: show my QR, scanning it sends a friend request
- [x] Meeting password
- [x] Change display name
- [x] Scheduled messages
- [x] Delete my own messages
- [x] Send files, videos, photos
- [x] First-visit "allow notifications" prompt
- [x] LINE-like "piron" chime for incoming messages
- [ ] Group chat (create with friends, add members, rename, leave, files, read counts, per-group mute, push)
- [ ] Fix: Google sign-in returns to the start page instead of the app
- [ ] Notifications when the site is closed: re-ask permission later instead of never
- [ ] Email notifications when away — waiting on the user's own email domain
- [ ] Call: screen share, in-call chat
- [x] Moved into this project with a new database (old users/records not yet imported)
- [x] Bottom tabs (friends / talk / online / settings)
- [x] Red dot on app icon for new messages
- [x] Green online dot next to names + online list
- [x] Group roster with friend requests
- [x] Forgot-password reset
- [x] Imported old users (5), friends, messages and groups from the database backup; users set a new password via "forgot password" or Google
- [ ] Old attached files/avatars — the storage exports were empty; waiting on the real files
- [x] Resume saved login when reopening the app
- [x] Calendar date separators in direct and group chats
- [x] Admin screen: last sign-in shown as time ago
- [x] Friends list: show how long ago each friend last signed in
- [x] Online screen: last sign-in time ago for offline friends
- [x] Message reactions (stamps) in direct and group chats
- [x] Pin chats to the top of the list
- [x] Admin screen: show each account's ID and friend code
- [x] Going online counts as last sign-in; hidden/closed tab goes offline
- [x] Account switching (several accounts saved on one device)
- [x] Admin number shows the ordinary "10 digits" message to non-admins
- [x] Delete my own account for good (settings)
- [x] Last sign-in = last time online (recorded on coming online, leaving, and every 5 min while open); lists refresh when friends come or go

## Reliability and safety review

- [ ] TURN: authenticated short-lived credentials; relay verification waits for a TURN service
- [ ] Large meetings: keep mesh limitation explicit; SFU migration requires a provider
- [ ] Direct-message indexes for rate limits, conversations and unread counts
- [ ] Report accounts from friends and group roster; admin review
- [ ] Replace global online room with friend-only online reads and private notifications
- [ ] Database permission/function regression tests
- [ ] Fix documentation, group-chat roadmap status and secret-file ignores
- [ ] Group messages: immutable first-read receipts with reader names and dates; legacy timestamps unknown

## Current request (earlier safety review deferred)

- [ ] Show group first-read names and times
- [ ] Photo 1GB, video 15 minutes; implement 5GB uploads; 10,000MB waits for another storage provider
- [ ] Reading messages records last activity
- [ ] Reduce device loading and server orphan uploads without deleting history; stored history necessarily uses capacity
- [ ] Improve call signaling stability (TURN/SFU deferred)
- [ ] Edit messages, thread replies, safe text formatting in direct and group chats
- [ ] Privacy policy and terms explaining operator access and encryption limits (no contact address, as requested)
- [x] Moved into this project again (new database, records imported)
- [x] Voice messages: free on-device transcription + short summary inside the message
- [ ] Notifications: every device must turn notifications on again once (new push key)
