# aqi-anomaly-dashboard: interface design

Reference: [mintlify design analysis](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/mintlify/DESIGN.md), curated by VoltAgent. This is an independent adaptation; no affiliation, brand assets or proprietary fonts.

Light reading workspace by default, with an optional dark theme. Mint active states, white surfaces and a fixed palette (see `web/src/styles/tokens.css`; new tokens may only alias existing values).

2026-11 relayout, "weather app × lab notebook": the home page opens on a "now → next 24 hours" board (one AQI-coloured hour strip per location, P50 fill with a P90 top stripe). Analysis pages read as numbered chapters: a one-sentence takeaway computed from the data, then the chart, then a "how to read" margin note. Navigation is a 248px notebook index rail at 1200px and wider, a sticky top bar from 641px to 1199px (chapters beside the brand from 1100px, on their own row below that, so all six always fit), and a bottom tab bar on phones.

2026-11 refinement pass (palette unchanged): one chip metric for eyebrows, badges, tags and AQI chips (24px high, 13px bold, tabular figures); one motion vocabulary (`--duration` / `--ease`, finite transitions only, zeroed under reduced motion); hairline gridlines with one firmer baseline and short tick marks; axis ticks chosen from the chart's measured width (`web/src/lib/chart-layout.ts`), so phones get date-only labels at midnight; the P10–P90 band has hairline edges and the forecast side of the chart a faint tint; map labels are placed by a small collision search and drawn at a fixed on-screen size; empty, loading and error states share one card shape with a marker.

2026-11 documentation-grade pass (palette unchanged). 參考 awesome-design-md（MIT）的 Mintlify DESIGN.md 版面與字體規則，配色維持本站. One idea, the section wash, comes from the same collection's NerdWallet analysis. Only non-colour rules were adopted; the reference colours, fonts, logos and wording were not. New tokens in `tokens.css` are spacing, radius and type values or aliases of existing colours (`--wash` = `--bg-sunken`, `--tile` = `--accent-soft`, `--tile-ink` = `--accent`); no colour value changed and no colour literal was added.

- Reading type: 16px body at 1.7 line height, page briefs and ledes at 1.8; prose, takeaways and briefs share one measure of 40em (about 40 CJK characters per line); chapter takeaways are an 18px subtitle rather than a second heading; headings at 1.3 line height (h1 1.2), negative tracking on h1 only.
- Spacing: 4px base. 48px between overview bands (`--gap-band`), 32px between analysis sections (`--gap-section`), 24px card padding (`--pad-card`), 12/16px table cells (`--pad-row`).
- Radius scale: 4px code chips, 6px nav rows, 8px controls, inputs, notes and table frames, 12px cards, 16px for the one feature panel per page (the 24-hour board, the what-if reading, the overview's chapter-index wash), pills for buttons, toggles, badges and chips.
- Elevation (2026-12 hierarchy pass): the page background is one step deeper than the cards (`--bg` #f4f8f6 under white surfaces), and cards, figure rows and "how to read" notes rest on a faint shadow so sections stand apart. The overview's linked cards (insight cards and chapter cards) also lift 2px on hover-capable devices; floating chrome (the phone tab bar, the sticky replay controls) keeps the stronger shadow.
- Sparing accent: sky blue marks what can be clicked (links, the active chapter, buttons' hover, the data badge, the overview's chapter tiles) and the key figures in a takeaway. Eyebrows, card-label icons and chapter number tiles are neutral (white or sunken surface, `--ink-soft` text, hairline). "How to read" notes sit on a soft sky-blue panel; an insight card that names one station's level carries that AQI band as a 4px top rule (the chip inside still states the label). Labels are at least 14px; stat notes stay to one short line, with explanations in the chapter's "how to read" note.
- Tabs: radio filters (who is going out, local or regional) are a toggle: pill options inside one washed track, the chosen option filled ink; 36px tall on desktop, 44px on phones.
- Data tables: 14px cells, header row on the wash, hairline row rules and no vertical rules, numbers right-aligned in tabular figures; a table outside a card gets its own 8px hairline frame.
- Icon tiles and section wash: chapter numbers inside an analysis page sit on a soft tint square (32px); the overview's chapter index shows each page's icon on a 40px tint square and sits on a pale wash panel holding white cards, instead of a bordered box.
- Page icons: one line icon per page (`web/src/components/pageIcons.ts`), shared by the rail, the top bar, the phone tab bar and the overview's chapter cards. Drawn in-house on a 24px grid with a 2px round stroke and `currentColor` (`web/src/components/Icon.tsx`), inline SVG so they stay inside the CSP and cost no request. Always decorative (`aria-hidden`): the text next to an icon carries the meaning. Smaller icons also lead card labels, secondary buttons, the data badge, the analysis page eyebrows (the page's own icon) and the error and empty states. Two marks are drawn in CSS as `currentColor` masks from data: SVGs, so every instance gets them without markup: a book before each "how to read" title and an external-link mark after links that open a new tab. Nav order: overview, propagation, anomalies, what-if, model, planner, data trust.
- Disclosures: chart data tables and disclosure cards share one rotating triangle marker, 44px tall, accent on hover.
- Controls finish (2026-12): selects share one drawn chevron instead of each platform's native arrow; any focused field gets a 3px `--accent-soft` ring (keyboard focus keeps the blue outline as well); buttons take a soft shadow under the pointer on hover-capable devices; the chosen toggle option sits on a small shadow; stat cells in a figure row open with the same faint sky-blue wash as the page headers; chapter number tiles carry a hairline in their own tint; scrollbars are thin and use `--line-strong`.
- Long lists that scroll inside a card (the anomaly event list on wide screens) fade their edge only where more items are hidden, using a scroll-driven mask; browsers without scroll-driven animations keep the plain list.

Use local system fonts (each platform's built-in CJK face first) in two weights only, 400 and 700, 16px body and 14px secondary text. No entrance animation on page content. Keep semantic data colors distinct from decorative accents. Preserve data labels, warnings, keyboard focus, chart tables, cancellation and existing route contracts. No external font or asset requests. Mobile controls retain at least 44px height. All pages reflow at 200% text; wide data tables scroll inside named keyboard-accessible regions.

The source collection is MIT licensed. Token and component adaptations retain its notice in THIRD_PARTY_DESIGN_NOTICES.txt.

## Calm layout (2026-12-25)

This section replaces earlier notes on headers, chapter numbers, chips, place cards and figure rows where they differ.

- One sky panel (`--sky`, 22px corners) per page holds the answer: the overview hero, the `page-answer` of an analysis page, the best window of a place. Page headers themselves have no background. No dark panels, ridgelines or glows.
- The overview opens on the place with the highest forecast: a computed headline, one large figure and its 24-hour chart. If the current value is already above every forecast hour, the headline says that now is the highest.
- Places are rows, not cards: value, one colour cell per remaining hour, peak, PM2.5, wind. The hourly figures sit in a closed disclosure below.
- Your county sits between the hero and the places: one select, then a computed sentence, the value and the same hourly strip. It is open on the page background, not a card. It always names the model and the counties sharing the cell; after 24 hours it stops showing a forecast.
- Navigation is a 216px rail with three groups (現在, 分析, 可信度). Tablets and phones keep one row of pages.
- An AQI level is a 9px dot, the number and the level name. Filled AQI colours appear only where the area is the data (map cells, strips, the hourly board).
- Corners: 10px controls, 18px cards, 22px sky panels. Toggles raise the chosen option on a white tile.
- Chapters have no numbers. "How to read" is a quiet margin note with a left rule.
- Brand colour is sky blue (`--accent: #1559b3`, ink `#0c2340`); green, yellow, orange and red are reserved for AQI levels.
- Large figures use `--font-figure` (system display fonts, weight 200–300), so the CSP stays `font-src 'self'`.

## Dark theme, outing hours and phone menu (2026-12-25)

- Light is the default and ignores the system preference. The header button names what it will do; the choice lives in `aqi:theme`. `web/public/theme.js` sets `<html data-theme="dark">` before the first paint, so the CSP needs no inline script. The build moves its tag to the end of `<head>` (`vite.config.ts`): a blocking script holds back every file listed after it.
- From 641px to 1199px the nine pages share one row below the brand; under 960px that row drops its icons so all of them fit.
- Dark overrides the tokens at the end of `tokens.css`: same roles, same AQI hues. The three darkest AQI bands are lighter there so they stay visible. New literal colours belong in the tokens, once per theme.
- On a phone the map is in the first screen: only the answer and one row of layers sit above it, the zoom buttons lie on the map, and the time and county controls follow below.
- A saved picture (`web/src/lib/shareImage.ts`) is drawn on a 1080px canvas from the current theme's tokens; its chart is rendered again off screen at 440px so the text stays readable in a chat.
- On the concentration map more means darker in the light theme and brighter in the dark one.
- The overview's `h1` is a fixed question that `index.html` already contains; the computed answer below it keeps the large type.
- The suggested outing hours are underlined in the county's own strip. If no window meets the limit, the sentence says so first and then names the least bad one.
- Phones show four tabs and 更多, which opens a sheet above the bar and closes on Esc, on an outside tap and after a choice.
- The model page keeps each chapter's sentence and main chart open; tables, secondary charts and, below 1100px, the reading notes open on demand.
