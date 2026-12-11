# Bootkeh character pictures

One picture per character, named by the role id from `assets/bootkeh-data.js` / `assets/bootkeh-roles-extra.js`
(for example `washerwoman.webp`, `fortune_teller.png`). Formats: .webp, .png, .jpg, .jpeg.

Push the picture; build.py (`build_bootkeh_art`) makes a .webp copy of a .png/.jpg (max 640px) and lists every picture
in `assets/bootkeh-art-list.js`. Roles without a picture show a framed placeholder with their emoji.
A role can also point at its own picture with an `"image"` field (a file name here, or a full https address).

Use only pictures you made or have the right to use — not the official Blood on the Clocktower artwork.
