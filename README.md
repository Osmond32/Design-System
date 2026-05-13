# 🔍 DESIGN SYSTEM GENERATOR (Free Version)

Analyze **any website** and automatically generate a **complete DESIGN_SYSTEM.md** in **20-30 seconds**.

**Free. No API key. Zero complications.**

---

## ⚡ Quick Start

### 1️⃣ Install (one time only)

```bash
npm install
```

### 2️⃣ Use

```bash
node analyze-standalone.js https://www.example.com
```

### 3️⃣ Check

Open the file: `DESIGN_SYSTEM_*.md`

**Done!** 🎉

---

## 📋 What It Extracts:

- ✅ CSS Colors → Tailwind classes
- ✅ Font sizes → Tailwind font scale
- ✅ Navigation / Internal links
- ✅ Headings and sections
- ✅ Buttons / CTA
- ✅ Forms
- ✅ Page structure
- ✅ Responsive patterns

---

## 💡 Examples

```bash
# Restaurant website
node analyze-standalone.js https://www.restaurant.com

# Agency website
node analyze-standalone.js https://www.agency.com

# E-commerce website
node analyze-standalone.js https://www.shop.com

# Output to specific folder
node analyze-standalone.js https://www.example.com --output ./my-project
```

---

## ⏱️ Performance

```
Scraping:    10-20 seconds
Generation:  2-5 seconds
─────────────────────
TOTAL:       15-30 seconds ⚡
```

---

## 🚀 Next Steps

1. Open the generated `DESIGN_SYSTEM_*.md` file
2. Add it to your React project folder
3. Share with Claude Code / Gemini
4. They develop the site following the guidelines

---

## 📌 Requirements

- Node.js 16+
- npm 7+
- Internet connection

---

## 🐛 Troubleshooting

```bash
# Error: "Cannot find module 'puppeteer'"
npm install

# Error: Timeout loading
# → Try again, the site might be slow

# Generated file seems incomplete
# → Check if the page loaded properly
```

---

## 📝 Version

This is the **FREE version** (standalone, no API key).

For a **more detailed AI-powered version**, look for `analyze.js` (requires Claude API).

---

**Enjoy the tool!** 🚀
