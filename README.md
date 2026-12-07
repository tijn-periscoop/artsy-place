# Studio Bakker

Portfolio site of Studio Bakker, the design studio of Tijn Bakker. Built with HTML, CSS and JavaScript and hosted on GitHub Pages at tijnbakker.com.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home: full-screen projects that change while scrolling |
| `work.html` | Work: grid with all projects |
| `projects.html` | Index: list with title, disciplines and year |
| `about.html` | About: the studio |
| `project.html?p=<slug>` | Project page (one template for all projects) |

`information.html` redirects to `/about` for old links.

## Editing content

All content lives in **`data.js`**:

- `studio`: name, phone, email, Instagram, the about text (one string per paragraph) and the lists on About.
- `projects`: one block per project with `slug`, `title`, `client`, `disciplines`, `year`, `hero`, optional `video` (mp4) or `youtube` (video id), `gallery` and `intro`.
  - `home: true` puts the project on the homepage.
  - The order in the file is the order on the site.

Your own images can go in an `images/` folder and be referenced as `"images/name.jpg"`.

After changing `data.js`, `app.js` or `style.css`, raise the version number (`?v=…`) in the HTML files so browsers load the new files straight away.

## Effects

- Smooth scrolling with Lenis
- Home: fixed projects that switch halfway down the screen
- Header in mix-blend-mode: difference
- Desktop: full menu; tablet and phone: full-screen menu
- Scale-in when elements come into view
- Project page: the main image stays in place while the content slides over it
- YouTube videos only appear once they are playing, without YouTube branding
- Fade between pages

## Local preview

Open the folder with a simple web server, for example:

```
npx serve .
```
