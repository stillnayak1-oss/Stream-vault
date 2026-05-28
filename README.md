# 🎬 StreamVault — Entertainment Intelligence Dashboard

StreamVault is a premium, client-side entertainment intelligence dashboard that catalogs, analyzes, and compares premium television series and movie franchises from HBO, Paramount+, Netflix, Disney+, Apple TV+, Prime Video, FX, and Showtime. 

Built with rich **3D glassmorphic visual aesthetics**, modern fluid animations, and a highly responsive design system, it provides users with real-time insights into IMDB ratings, public sentiment breakdowns, major award leaderboards (Emmys, Golden Globes, SAG, BAFTA, Oscars), and global regional popularity.

---

## ✨ Features & Capabilities

### 1. 📊 Deep Analytics & Comparison
- **Visual Performance Radar:** Visual comparison of studios across average rating, sentiment rating, total titles, and award count.
- **Rating Distributions:** Live histogram plotting TV series count across different rating levels.
- **Genre Landscapes:** Dynamic doughnut charts breaking down catalog diversity.

### 2. 🔍 Dynamic Suggestion Engine & Filter Panels
- **Acronym & Smart Matching:** Search queries match show titles as well as common abbreviations (e.g., searching `"GoT"` highlights *Game of Thrones*, `"BB"` finds *Breaking Bad*).
- **Simultaneous Multi-layer Filters:** Filter rankings instantly by Studio, Region, Genre, Rating constraints, and specific major Award winnings.
- **Dynamic Dropdowns:** Animated 3D dropdown controls that slide and reveal options with clean elastic easing transitions.

### 3. 🎬 Interactive Modal detail Breakdowns
- **Interactive Multi-tab view:** Switches smoothly between an `Overview` tab (containing detailed metascores, awards lists, and public quotes) and an `Episodes` tab.
- **Season-by-Season Episode Timeline:** Dynamic vertical timelines containing:
  - Curated, handcrafted titles and summaries for popular flagship shows (*Chernobyl*, *Succession*, *Breaking Bad*, etc.).
  - A smart procedural, context-aware generator that produces authentic episode names, plot summaries, and appropriate rating variance for other titles.
- **Franchise Filmography Breakdowns:** Fully clickable movie franchise cards opening detailed lists of films, total box office gross earnings, Oscar wins, and comprehensive plot synopses.

### 4. 🧠 Conversational Offline AI Recommender
- A floating chat panel containing a localized recommender engine that analyzes user natural language input (genre, mood, description, or favorite shows) to instantly recommend the top matching titles from the database.

### 5. ⚡ Power-User Keyboard Navigation
- Focus search quickly by pressing `/` or `Ctrl + K`.
- Clear current active query and close open modal cards via `Esc`.
- Navigate dropdown selections using `ArrowUp`, `ArrowDown`, and `Enter`.
- Open a beautiful shortcuts cheat-sheet panel instantly with `?`.

### 6. 🌐 Deep Linking & URL State Synchronization
- Filters, active search queries, active sorting choices, and layout tabs are automatically synced to the browser's URL path. Sharing the URL lets other users view the exact dashboard state!

---

## 🛠️ Technical Stack

- **Structure:** Semantic HTML5 and premium components.
- **Style:** Modern Vanilla CSS3 featuring custom properties, fixed linear/radial meshes, grain overlays, CSS variables, layered 3D shadows, flex/grid layouts, and cubic-bezier transitions.
- **Logic:** Native ES6 JavaScript (Strict Mode, Modular IIFE design, absolute zero heavy compiler or framework overhead).
- **Libraries:** Chart.js (CDN) for native responsive analytics drawing.

---

## 📂 File Structure

```text
├── index.html       # Structural layout, UI panels, icons, overlays, and modals
├── style.css        # Core design tokens, 3D animations, grids, custom dropdowns, and layouts
├── app.js           # State managers, binders, local AI recommender, and template rendering logic
├── data.js          # Core database storing all TV series, movie franchises, and regional metadata
└── README.md        # Technical repository documentation and setup guide
```

---

## 🚀 Getting Started

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/streamvault.git
   cd streamvault
   ```
2. **Launch locally:**
   Simply double-click `index.html` to open it in your browser or run a lightweight local static server:
   ```bash
   # Using Python
   python -m http.server 8000
   
   # Using Node.js
   npx serve .
   ```
3. **Open in browser:** Access the dashboard at `http://localhost:8000` (or the respective port).
