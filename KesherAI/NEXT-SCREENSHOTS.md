# Screenshots still to capture (for roeetal.com/KesherAI)

Done (captured from the real app, 1280 px desktop and Pixel 7 phone, English and Hebrew):
home (new design), tasks, lead (Lead chat), travel (Travel page), phone-lead.

Still missing. The page works without them, because it uses the older shots for these parts:

| Key | Screen | Where it shows on the page | Why it is missing |
|---|---|---|---|
| approvals | An approval card in the chat (diff, "for 24 hours") | "Local AI" section | needs a pending approval in a chat |
| workspace | Engine workspace card in the chat and the panel (Scene, View, Code, Console) | "Game tools" section | needs a running Unreal, Unity or Godot project |
| scene-diff | A scene diff approval card (Unity) | "Game tools" section | needs a Unity project with a pending change |
| material-graph | Material graph with the live preview | "Game tools" section | needs an engine connection |
| scene-live | Live scene view, and its phone version | "Game tools" section | needs an engine connection |
| flights | Flight price board in the chat, shekels first, month heat map | "Travel" section | needs a Travelpayouts key, so the sandbox shows the key warning |
| phone-chat | Phone: chat with an approval | phone gallery | needs an approval card |

The Designs tab batch "Publish all to folder" gives real shots through Google Drive: use those where they match.
Capture on the real PC for the rows that need an engine or a flight key. Add each key to `media/media.js` and to `NAMES` in `index.html`.
