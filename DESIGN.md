# Google Photos — UI/UX analysis

Checked on 9 December 2026, at desktop (1440 px) and mobile (390 px) widths.

**What was looked at**

- When you are logged out, `photos.google.com` redirects to the public page `google.com/photos/about/`. That page was tested live: screenshots, page structure, weight, and basic accessibility.
- The **signed-in app** (your photo library) was not opened, because that would mean logging into a real account. The notes about the app come from how it publicly works, not from a test session.

---

## 1. Quick summary

| Area | Score | One line |
|---|---|---|
| Visual design | ⭐⭐⭐⭐⭐ | Clean, calm, consistent. Lots of white space, rounded cards, one blue accent. |
| Structure / navigation | ⭐⭐⭐⭐ | A sticky section menu that follows you down a very long page. |
| Content / message | ⭐⭐⭐⭐ | Every block shows a real benefit with a real photo or video. |
| Mobile | ⭐⭐⭐⭐ | Same story, stacked well. The page gets very long (about 17,000 px). |
| Performance | ⭐⭐ | Very heavy: about 109 requests, 32 videos and roughly 50 MB if you scroll it all. |
| Accessibility | ⭐⭐⭐⭐ | Pause buttons on videos, reduced-motion support, skip link, alt text on all images. Two H1 headings. |
| Conversion focus | ⭐⭐⭐ | One goal ("get the app"), but too many differently worded buttons and two QR codes. |

---

## 2. What is GOOD ✅

### 2.1 A clear, calm visual system
![Hero desktop](img/01-hero-desktop.png)

- **Typography:** one font family (Google Sans) in three styles — Display for headings, Text for body, and the base style for buttons. The headings are very large and the body text is short.
- **Colour:** one action colour (Google blue) on white and soft tints such as light blue and light green. The photos bring the rest of the colour, so the design never competes with them.
- **Shapes:** large rounded cards (about 24–32 px radius) and pill-shaped buttons, the same everywhere. That makes it feel like one product.
- **White space:** sections breathe, so only one idea is on screen at a time.

### 2.2 The story is built in sections
The page reads like chapters:

1. **Hero** — a seasonal hook ("Relive your 2026 story with Recap")
2. **Core value** — storage + AI tools, shown as two cards
3. **Objection handling** — "Got an iPhone? We've got you covered."
4. **Features by job** — Search → Edit → Create → Organize → Share → Safety
5. **News** — "The latest from Photos"
6. **FAQ** — the remaining doubts
7. **Final call to action** — "Download Google Photos" with store badges

The features are grouped by **what the user wants to do**, not by internal feature names. This is the strongest idea on the page.

### 2.3 Sticky section navigation
![Sticky nav](img/03-sticky-nav-cards.png)

A floating pill menu (Search / Edit / Create / Organize / Share / Safety + "Get the app") follows you as you scroll and highlights the section you are in.

- On a very long page, it tells you where you are and lets you jump.
- The main button is always one click away.

### 2.4 Showing instead of telling
![Feature rows](img/04-feature-rows.png)

- Every feature is shown with a real photo, a short video, or a before/after slider (Photo Unblur).
- The headings are short and focus on benefits: "Distractions are a distant memory", "Go from blurry to breathtaking".
- Each block has one small "Learn more" link, so there is no wall of text.

### 2.5 Alternating rhythm
- Media sits left and text right, then the reverse.
- Two-column cards alternate with full-width blocks.
- Light background tints change per section (blue, green, white).

This keeps a very long page from feeling repetitive.

### 2.6 Accessibility basics done right
- **Videos:** every video has a visible **pause button**, and none autoplays with sound.
- **Reduced motion:** the CSS respects `prefers-reduced-motion`.
- **Skip link:** a "skip to content" link is present.
- **Alt text:** all 27 images have an `alt` attribute, and there are no unlabeled links.
- **Footnotes:** small superscript numbers (¹ ² ³) keep the claims honest without cluttering the copy.

### 2.7 Mobile adapts sensibly
![Hero mobile](img/02-hero-mobile.png)

- The menu collapses into a hamburger, and the "Get the app" button stays visible in the header.
- Text stays centred and short, and cards stack into one column.

### 2.8 (Signed-in app — from its public behaviour)
- **Photos first:** a dense, date-grouped grid with almost no visible interface around it.
- **Search first:** you search for "dog", "beach 2023" or a person instead of scrolling.
- **Few top-level areas:** a short left rail (Photos, Explore/Collections, Sharing, Library) on desktop, a bottom bar on mobile.
- **Timeline scrubber** on the right edge, for jumping through years quickly.
- **Selection:** checkmarks appear on hover, and actions show only once something is selected.

---

## 3. What is BAD ❌

### 3.1 Far too heavy
- On load: **109 requests, 25 scripts and 19 video files**, with **32 `<video>` elements** on the page.
- If you scroll the whole page, it transfers roughly **50 MB**.
- `DOMContentLoaded` arrives quickly (about 0.6 s), but the page needs about **40 s** to settle completely.

On a slow mobile connection or a capped data plan, this is expensive. Google can afford it; a personal site cannot.

### 3.2 Extremely long page
About **14,300 px on desktop and 17,200 px on mobile** — roughly 16–20 screens. Most visitors never reach the FAQ or the final call to action. The sticky menu helps, but the length is still the main UX cost.

### 3.3 Too many buttons, labeled differently
![Organize](img/05-organize.png)

- **One goal, many labels:** "Get the app", "Get your Recap", "Visit Google Photos", "Download Google Photos", "Unlock even more", "Get even more with Google One", plus the store badges. That is a lot of different words for what is mostly the same goal.
- **Two QR codes:** a floating QR card stays on the right edge on desktop and **covers part of the content** (it overlaps photos in several sections), and a second QR appears in the footer area.

### 3.4 The hero changes with the season
The hero promotes "Recap 2026", a seasonal campaign. A first-time visitor who doesn't know the product doesn't get the core promise ("store, find and edit your photos") straight away; it only comes in the second block.

### 3.5 Semantic and SEO details
- **Two `<h1>` headings** on one page (the animated "Makes editing / organization / search / photos feel like magic" and "Relive your 2026 story"). There should be one main H1.
- The animated H1 is built from separate word pieces, so it reads oddly to screen readers and in the page structure.
- **Repeated headings:** five identical H3s ("Easily search your memories for…") in the search section don't describe their own content.

### 3.6 Little information near the top
- The top menu has only **two** items: Overview and Photo editing.
- Pricing, privacy and storage questions are far down the page or on other sites (Google One).
- A visitor with one specific question has to scroll or leave the page.

### 3.7 FAQ hidden in collapsed panels
![FAQ](img/06-faq-download.png)

All answers are collapsed behind "+" buttons, and the section then sends you to "Learn more" on an external help page. That's fine for scanning, but you can't skim the answers.

---

## 4. Using this structure for your personal site

### 4.1 What to KEEP 👍
1. **Sections that tell a story** — Hero → what I do → proof → how I work → FAQ → contact. Each section has **one idea**.
2. **Group by the visitor's goal, not your internal labels.** For example "Hire me for websites / for plugins / for design" instead of "Skills / Tools / Stack".
3. **One accent colour + neutrals + big type.** It looks premium and is easy to keep consistent.
4. **Show, don't tell:** real screenshots, short clips, before/after sliders of your work, a photo of you.
5. **A sticky section menu** — but only if the page is long. On a short page, a normal header is enough.
6. **Accessibility basics:** pause on any motion, `prefers-reduced-motion`, alt text, a skip link, good contrast.
7. **Honest small print:** footnotes or short notes instead of big claims.

### 4.2 What to do BETTER than Google Photos 🚀
| Google Photos does | You should do |
|---|---|
| About 50 MB, 32 videos | **Under 2–3 MB per page.** Use AVIF/WebP images and lazy loading, and play a video only on click (poster image + play button). At most 1–2 short muted loops. |
| 16–20 screens long | **5–7 sections.** Move detail to sub-pages (/projects/xyz, /blog/…). |
| 6+ different button labels | **One main button with one label** (e.g. "Let's talk" or "Hire me") and at most one secondary ("See my work"). Repeat the same words everywhere. |
| A floating widget over the content | No floating badges or QR codes covering content. If you need something sticky, use a small header button. |
| A seasonal hero | Put the **permanent promise** in the hero: who you are + what you do + for whom, in one line. Put news or offers in a small badge or a later section. |
| Two H1s, repeated H3s | **One H1** per page; every H2/H3 is unique and descriptive (better for SEO and screen readers). |
| Pricing/FAQ hidden or external | Answer the top 3–5 questions **on the page** (price range, availability, process, timeline). Keep the collapsed panels short. |
| Two top-menu items | 4–5 clear items: Work · About · Services · Blog · Contact. |

### 4.3 Checklist before you build
- [ ] **One sentence:** what should a visitor do after 10 seconds? (Contact? View work? Download?) Design everything around that one action.
- [ ] **Content first:** write the copy and collect real screenshots or photos *before* designing. The Google page works because its media is strong.
- [ ] **Design tokens:** 1 font family (2 weights), 1 accent colour + 3 neutrals, 1 corner radius, an 8 px spacing scale.
- [ ] **Mobile first:** design at 390 px first; check that tap targets are at least 44 px and text at least 16 px.
- [ ] **Performance budget:** Largest Contentful Paint under 2.5 s on 4G and total page weight under 3 MB; check with Lighthouse / PageSpeed.
- [ ] **Accessibility:** contrast 4.5:1 for text, keyboard focus visible, pause buttons for motion, alt text, one H1.
- [ ] **SEO:** a unique title and meta description per page, Open Graph image, structured data (`Person`), a sitemap.
- [ ] **Trust:** testimonials or client logos, links to GitHub / WordPress.org profile / LinkedIn, a real photo.
- [ ] **Contact:** a short form (name, email, message) plus a direct email link; tell people when you'll reply.
- [ ] **Measure:** simple, privacy-friendly analytics to see whether people reach the contact section.

### 4.4 A suggested page outline (inspired by this site, made lighter)
1. **Hero** — name + one-line promise + main button + a photo or short muted work clip *(1 screen)*
2. **What I do** — 3 cards (e.g. WordPress plugins · Custom sites · UI design) *(like the "15 GB / AI tools" cards)*
3. **Selected work** — 3–4 projects in alternating image/text rows, each with a "Read case study" link *(like the feature rows)*
4. **How I work** — 3–4 steps with icons
5. **Proof** — testimonials, numbers (installs, clients, years)
6. **FAQ** — 4–5 questions, collapsible
7. **Contact** — the same main button text as the hero, plus the form

**Rule of thumb:** borrow Google Photos' *calm design system and goal-based structure*, but not its *weight, length and button sprawl*.
