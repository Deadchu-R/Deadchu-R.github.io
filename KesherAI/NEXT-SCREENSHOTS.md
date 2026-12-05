# Screenshots still to capture (for roeetal.com/KesherAI)

The page works without these: it reuses the screenshots in `media/en/shots` and `media/he/shots`, which show the older design.
They could not be captured in the build sandbox (no existing capture script for the site shots in the app repo, and the
new screens need a real PC with the engines and a flight key). Capture them from the real app at 1280 px (desktop) and
390 px (phone), in both languages, then save them as `<key>.webp`, `<key>-s.webp` (half size) and `phone-<key>.webp`,
and add the key to `media/media.js` (plus a name in `NAMES` in `index.html`).

The Designs tab batch "Publish all to folder" gives real shots through Google Drive: use those where they match.

| Key | Screen | Where it shows on the page |
|---|---|---|
| home (new design) | The new chat home with the model picker (CPU model on top) | hero, replaces `home.webp` |
| lead | Lead chat with the waiting panel and an approval card | "Local AI" section |
| approvals | An approval card in the chat (diff, "for 24 hours") | "Local AI" section |
| tasks (new design) | Task inbox with providers and usage | gallery |
| workspace | Engine workspace card in the chat and the panel (Scene, View, Code, Console tabs) | "Game tools" section |
| scene-diff | A scene diff approval card (Unity) | "Game tools" section |
| material-graph | Material graph with the live preview | "Game tools" section |
| scene-live | Live scene view, and its phone version | "Game tools" section |
| flights | Flight price board in the chat, shekels first, month heat map | "Travel" section |
| travel | The Travel page (flights, stays, tours, saved) | "Travel" section |
| phone-chat, phone-lead | Phone: chat with approval, lead chat | gallery (phone tab) |
