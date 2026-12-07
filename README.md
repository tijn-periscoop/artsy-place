# Studio Bakker

Portfoliosite van Studio Bakker, gebouwd in HTML, CSS en JavaScript en gehost via GitHub Pages.

## Pagina's

| Bestand | Pagina |
| --- | --- |
| `index.html` | Home: schermvullende projecten die wisselen tijdens het scrollen |
| `work.html` | Work: raster met alle projecten |
| `projects.html` | Index: lijst met titel, disciplines en jaar |
| `information.html` | Information: over de studio |
| `project.html?p=<slug>` | Projectpagina (één template voor alle projecten) |

## Inhoud aanpassen

Alle inhoud staat in **`data.js`**:

- `studio`: naam, telefoon, e-mail, Instagram, over-tekst en de lijsten op Information.
- `projects`: één blok per project met `slug`, `title`, `client`, `disciplines`, `year`, `hero`, optioneel `video`, `gallery` en `intro`.
  - `home: true` zet het project op de homepage.
  - De volgorde in het bestand is de volgorde op de site.

Eigen beelden kun je in een map `images/` zetten en verwijzen als `"images/naam.jpg"`.

## Effecten

- Vloeiend scrollen met [Lenis](https://github.com/darkroomengineering/lenis)
- Home: vaste projecten die halverwege het scherm wisselen
- Header in `mix-blend-mode: difference`
- Desktop: uitgeschreven menu; tablet en telefoon: schermvullend menu met gespreide links
- Inschalen vanuit linksboven bij in beeld komen
- Projectpagina: hoofdbeeld blijft staan, inhoud schuift er overheen
- Fade bij paginawissel

## Lokaal bekijken

Open de map met een simpele webserver, bijvoorbeeld:

```bash
npx serve .
```
