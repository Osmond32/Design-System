#!/usr/bin/env node

import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────
function log(msg) {
  console.log(`\x1b[36m[analyzer]\x1b[0m ${msg}`);
}
function success(msg) {
  console.log(`\x1b[32m[✓]\x1b[0m ${msg}`);
}
function warn(msg) {
  console.log(`\x1b[33m[!]\x1b[0m ${msg}`);
}
function error(msg) {
  console.log(`\x1b[31m[✗]\x1b[0m ${msg}`);
}

// ─────────────────────────────────────────
// UTILITY FUNCTIONS
// ─────────────────────────────────────────

function rgbToHex(rgb) {
  const match = rgb.match(/\d+/g);
  if (!match || match.length < 3) return rgb;
  const [r, g, b] = match.map(Number);
  return '#' + [r, g, b].map(x => {
    const hex = x.toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('').toUpperCase();
}

function hexToTailwindClass(hex) {
  const colorMap = {
    '#FF0000': 'red-600',
    '#FF1744': 'red-500',
    '#0000FF': 'blue-600',
    '#1E40AF': 'blue-800',
    '#2563EB': 'blue-600',
    '#3B82F6': 'blue-500',
    '#60A5FA': 'blue-400',
    '#FFFFFF': 'white',
    '#000000': 'gray-900',
    '#F3F4F6': 'gray-100',
    '#F9FAFB': 'gray-50',
    '#FFB300': 'amber-500',
    '#FCD34D': 'yellow-300',
    '#FEF3C7': 'amber-100',
    '#10B981': 'green-600',
    '#6B7280': 'gray-500',
    '#9CA3AF': 'gray-400',
    '#D1D5DB': 'gray-300',
    '#E5E7EB': 'gray-200',
  };

  if (colorMap[hex]) return colorMap[hex];

  const keys = Object.keys(colorMap);
  const closest = keys.reduce((prev, curr) => {
    const prevDist = colorDistance(hex, prev);
    const currDist = colorDistance(hex, curr);
    return currDist < prevDist ? curr : prev;
  });

  return colorMap[closest] || 'gray-600';
}

function colorDistance(color1, color2) {
  const c1 = parseInt(color1.slice(1), 16);
  const c2 = parseInt(color2.slice(1), 16);
  const r1 = (c1 >> 16) & 255;
  const g1 = (c1 >> 8) & 255;
  const b1 = c1 & 255;
  const r2 = (c2 >> 16) & 255;
  const g2 = (c2 >> 8) & 255;
  const b2 = c2 & 255;
  return Math.sqrt((r1-r2)**2 + (g1-g2)**2 + (b1-b2)**2);
}

function pxToTailwind(px) {
  const size = parseInt(px);
  const map = {
    12: 'text-xs',
    14: 'text-sm',
    16: 'text-base',
    18: 'text-lg',
    20: 'text-xl',
    24: 'text-2xl',
    30: 'text-3xl',
    36: 'text-4xl',
    48: 'text-5xl',
    60: 'text-6xl',
  };
  return map[size] || `text-[${size}px]`;
}

function detectSiteType(url, domData) {
  const urlLower = url.toLowerCase();
  
  if (urlLower.includes('restaurant') || urlLower.includes('food') || urlLower.includes('cafe')) {
    return 'Restaurant/Food';
  }
  if (urlLower.includes('service') || urlLower.includes('plumb') || urlLower.includes('electr')) {
    return 'Services';
  }
  if (domData.buttons.some(b => b.toLowerCase().includes('menu') || b.toLowerCase().includes('order'))) {
    return 'Restaurant/Food';
  }
  if (domData.buttons.some(b => b.toLowerCase().includes('quote') || b.toLowerCase().includes('contact'))) {
    return 'Services';
  }
  if (domData.buttons.some(b => b.toLowerCase().includes('shop') || b.toLowerCase().includes('cart'))) {
    return 'E-commerce';
  }
  if (domData.navItems.some(n => n.text.toLowerCase().includes('blog'))) {
    return 'Blog/Content';
  }
  
  return 'Business/Corporate';
}

// ─────────────────────────────────────────
// SCRAPING
// ─────────────────────────────────────────
async function scrapeSite(url) {
  log(`Opening browser for: ${url}`);

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  await page.setUserAgent(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'
  );

  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
  } catch (e) {
    warn('Timeout or loading error, trying anyway...');
  }

  await new Promise(r => setTimeout(r, 2500));

  log('Extracting DOM data...');
  const domData = await page.evaluate(() => {
    const allElements = document.querySelectorAll('*');
    const colors = new Set();
    const fontSizes = new Set();
    const fontFamilies = new Set();
    const fontWeights = new Set();

    allElements.forEach(el => {
      const style = window.getComputedStyle(el);
      
      if (style.color && style.color !== 'rgba(0, 0, 0, 0)') {
        colors.add(style.color);
      }
      if (style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        colors.add(style.backgroundColor);
      }
      
      if (style.fontSize) fontSizes.add(style.fontSize);
      if (style.fontFamily) fontFamilies.add(style.fontFamily.split(',')[0].trim());
      if (style.fontWeight) fontWeights.add(style.fontWeight);
    });

    const links = Array.from(document.querySelectorAll('a[href]'))
      .map(a => ({ text: a.innerText.trim(), href: a.getAttribute('href') }))
      .filter(l => l.href && !l.href.startsWith('http') && l.href !== '#' && l.text.length > 0)
      .slice(0, 30);

    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .map(h => ({ tag: h.tagName, text: h.innerText.trim() }))
      .filter(h => h.text.length > 0)
      .slice(0, 20);

    const buttons = Array.from(document.querySelectorAll('button, a.btn, [class*="btn"], [class*="cta"]'))
      .map(b => b.innerText.trim())
      .filter(b => b.length > 0 && b.length < 50)
      .slice(0, 15);

    const navItems = Array.from(document.querySelectorAll('nav a, header a'))
      .map(a => ({ text: a.innerText.trim(), href: a.getAttribute('href') }))
      .filter(a => a.text.length > 0 && a.text.length < 30)
      .slice(0, 15);

    const title = document.title;
    const metaDesc = document.querySelector('meta[name="description"]')?.content || '';

    const sections = Array.from(document.querySelectorAll('section, main > div, [class*="section"]'))
      .map(s => ({
        tag: s.tagName,
        class: s.className.substring(0, 100),
        id: s.id,
        firstHeading: s.querySelector('h1, h2, h3')?.innerText.trim() || ''
      }))
      .filter(s => s.firstHeading.length > 0)
      .slice(0, 15);

    const forms = Array.from(document.querySelectorAll('form'))
      .map(form => ({
        inputs: Array.from(form.querySelectorAll('input, select, textarea'))
          .map(i => ({ type: i.type || i.tagName, name: i.name, placeholder: i.placeholder }))
      }))
      .slice(0, 5);

    return {
      title,
      metaDesc,
      colors: Array.from(colors).slice(0, 30),
      fontSizes: Array.from(fontSizes).slice(0, 15),
      fontFamilies: Array.from(fontFamilies).slice(0, 5),
      fontWeights: Array.from(fontWeights).slice(0, 5),
      links,
      headings,
      buttons,
      navItems,
      sections,
      forms
    };
  });

  success('DOM data extracted');

  const subPages = [];
  const internalLinks = domData.links
    .filter(l => l.href && l.href.startsWith('/') && l.href.length > 1)
    .slice(0, 3);

  for (const link of internalLinks) {
    try {
      const subUrl = new URL(link.href, url).toString();
      log(`Analyzing sub-page: ${link.text}`);
      await page.goto(subUrl, { waitUntil: 'networkidle2', timeout: 20000 });
      await new Promise(r => setTimeout(r, 1500));

      const subData = await page.evaluate(() => ({
        title: document.title,
        headings: Array.from(document.querySelectorAll('h1, h2'))
          .map(h => h.innerText.trim())
          .filter(h => h.length > 0)
          .slice(0, 5)
      }));

      subPages.push({ url: subUrl, ...subData });
    } catch (e) {
      warn(`Unable to load ${link.text}`);
    }
  }

  await browser.close();
  success('Browser closed');

  return { domData, subPages };
}

// ─────────────────────────────────────────
// GENERATE DESIGN SYSTEM
// ─────────────────────────────────────────
function generateDesignSystem(url, scrapedData) {
  const { domData, subPages } = scrapedData;

  const siteType = detectSiteType(url, domData);

  const colorsHex = domData.colors.map(c => rgbToHex(c)).filter(c => c.startsWith('#'));
  const uniqueColors = [...new Set(colorsHex)];
  const tailwindColors = uniqueColors.map(hex => ({
    hex,
    tailwind: hexToTailwindClass(hex)
  })).slice(0, 10);

  const fontSizesProcessed = [...new Set(domData.fontSizes)]
    .map(size => ({
      px: size,
      tailwind: pxToTailwind(size)
    }))
    .sort((a, b) => parseInt(a.px) - parseInt(b.px));

  const pages = new Set();
  pages.add('/');
  domData.links.forEach(l => {
    if (l.href && l.href.startsWith('/')) {
      pages.add(l.href.split('?')[0]);
    }
  });
  subPages.forEach(p => {
    const pathname = new URL(p.url).pathname;
    pages.add(pathname);
  });

  const navbarItems = domData.navItems.slice(0, 8).map(n => `<Link to="${n.href || '/'}">${n.text}</Link>`).join('\n      ');

  let md = `# 🎨 DESIGN SYSTEM - ${siteType}\n\n`;
  md += `**Auto-generated by:** Design System Generator (Free Version)\n`;
  md += `**URL:** ${url}\n`;
  md += `**Date:** ${new Date().toLocaleDateString()}\n\n`;

  md += `## 📖 Introduction\n\n`;
  md += `**Site Type:** ${siteType}\n`;
  md += `**Title:** ${domData.title}\n`;
  md += `**Description:** ${domData.metaDesc}\n`;
  md += `**Recommended Stack:** React + Tailwind CSS\n\n`;
  md += `### Key Features\n`;
  md += `- Modern & responsive layout\n`;
  md += `- Reusable components\n`;
  md += `- Consistent design system\n`;
  md += `- Optimized for mobile/tablet/desktop\n\n`;

  md += `## 🗂️ SITE STRUCTURE\n\n`;
  md += `\`\`\`\n`;
  Array.from(pages).sort().forEach(p => {
    md += `${p}\n`;
  });
  md += `\`\`\`\n\n`;

  md += `## 🧭 NAVBAR / NAVIGATION\n\n`;
  md += `### Layout\n`;
  md += `\`\`\`jsx\n`;
  md += `<nav className="sticky top-0 z-50 bg-white shadow-md">\n`;
  md += `  <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">\n`;
  md += `    <div className="font-bold text-2xl">LOGO</div>\n`;
  md += `    \n`;
  md += `    <div className="hidden md:flex gap-8 text-sm font-semibold">\n`;
  md += `      ${navbarItems}\n`;
  md += `    </div>\n`;
  md += `    \n`;
  md += `    <button>CTA Button</button>\n`;
  md += `  </div>\n`;
  md += `</nav>\n`;
  md += `\`\`\`\n\n`;

  md += `## 🎨 COLOR PALETTE\n\n`;
  md += `### Extracted Colors\n`;
  md += `\`\`\`\n`;
  tailwindColors.forEach(c => {
    md += `${c.hex} → ${c.tailwind}\n`;
  });
  md += `\`\`\`\n\n`;
  md += `### Standard Tailwind Colors\n`;
  md += `\`\`\`\n`;
  md += `Primary:      bg-blue-600\n`;
  md += `Dark:         bg-blue-700\n`;
  md += `Light:        bg-blue-50\n`;
  md += `Background:   bg-white, bg-gray-50\n`;
  md += `Text Primary: text-gray-900\n`;
  md += `Text Secondary: text-gray-600\n`;
  md += `Border:       border-gray-200\n`;
  md += `\`\`\`\n\n`;

  md += `## 🔤 TYPOGRAPHY\n\n`;
  md += `### Font Sizes Found\n`;
  md += `\`\`\`\n`;
  fontSizesProcessed.forEach(f => {
    md += `${f.px} → ${f.tailwind}\n`;
  });
  md += `\`\`\`\n\n`;
  md += `### Font Families\n`;
  md += `\`\`\`\n`;
  domData.fontFamilies.forEach(f => {
    md += `- ${f}\n`;
  });
  md += `\`\`\`\n\n`;
  md += `### Font Weights\n`;
  md += `\`\`\`\n`;
  md += `font-normal   400\n`;
  md += `font-semibold 600\n`;
  md += `font-bold     700\n`;
  md += `\`\`\`\n\n`;

  md += `## 📏 SPACING & LAYOUT\n\n`;
  md += `\`\`\`\n`;
  md += `Section padding:  py-16 (default), py-20 (important), py-32 (hero)\n`;
  md += `Container:        max-w-6xl mx-auto px-4\n`;
  md += `Gap between cards: gap-6 (standard), gap-8 (large)\n`;
  md += `Margin bottom:    mb-4, mb-6, mb-8, mb-12, mb-16\n`;
  md += `\`\`\`\n\n`;

  md += `## 📄 MAIN PAGES\n\n`;
  
  domData.headings.slice(0, 6).forEach((h, i) => {
    md += `### ${i + 1}. ${h.text}\n`;
    md += `- URL: /${h.text.toLowerCase().replace(/\\s+/g, '-')}\n`;
    md += `- Components: Hero, Cards, Forms\n`;
    md += `- Layout: Responsive grid\n\n`;
  });

  md += `## 🎴 SHARED COMPONENTS\n\n`;
  md += `### Button Style\n`;
  md += `\`\`\`jsx\n`;
  md += `<button className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-bold transition-colors">\n`;
  md += `  CTA Text\n`;
  md += `</button>\n`;
  md += `\`\`\`\n\n`;

  md += `### Card Style\n`;
  md += `\`\`\`jsx\n`;
  md += `<div className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-all">\n`;
  md += `  Content\n`;
  md += `</div>\n`;
  md += `\`\`\`\n\n`;

  md += `### Input Style\n`;
  md += `\`\`\`jsx\n`;
  md += `<input className="border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600" />\n`;
  md += `\`\`\`\n\n`;

  md += `## 🔘 BUTTONS & CTA FOUND\n\n`;
  md += `\`\`\`\n`;
  domData.buttons.forEach(b => {
    md += `- ${b}\n`;
  });
  md += `\`\`\`\n\n`;

  md += `## 📋 FORMS\n\n`;
  if (domData.forms.length > 0) {
    domData.forms.forEach((form, i) => {
      md += `### Form ${i + 1}\n`;
      md += `\`\`\`\n`;
      form.inputs.forEach(input => {
        md += `- [${input.type}] ${input.name || input.placeholder || 'input'}\n`;
      });
      md += `\`\`\`\n\n`;
    });
  } else {
    md += `No forms found\n\n`;
  }

  md += `## 📱 RESPONSIVE BREAKPOINTS\n\n`;
  md += `\`\`\`\n`;
  md += `Mobile:  (default)        < 640px\n`;
  md += `Tablet:  md:              ≥ 640px\n`;
  md += `Desktop: lg:              ≥ 1024px\n`;
  md += `\`\`\`\n\n`;

  md += `### Responsive Grid Pattern\n`;
  md += `\`\`\`jsx\n`;
  md += `<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">\n`;
  md += `  {/* Card... */}\n`;
  md += `</div>\n`;
  md += `\`\`\`\n\n`;

  md += `## 🎨 HOVER & TRANSITIONS\n\n`;
  md += `\`\`\`jsx\n`;
  md += `// Button hover\n`;
  md += `className="hover:bg-blue-700 transition-colors"\n\n`;
  md += `// Card hover\n`;
  md += `className="hover:shadow-lg hover:scale-105 transition-all"\n\n`;
  md += `// Image hover\n`;
  md += `className="group-hover:scale-110 transition-transform"\n`;
  md += `\`\`\`\n\n`;

  md += `## ✅ IMPLEMENTATION CHECKLIST\n\n`;
  md += `- [ ] Setup React + Router + Tailwind\n`;
  md += `- [ ] Navbar with active links\n`;
  md += `- [ ] Footer\n`;
  md += `- [ ] Home page\n`;
  md += `- [ ] Internal pages\n`;
  md += `- [ ] Forms with validation\n`;
  md += `- [ ] Responsive testing\n`;
  md += `- [ ] Hover effects\n`;
  md += `- [ ] Meta tags / SEO\n`;
  md += `- [ ] Performance optimization\n\n`;

  md += `---\n\n`;
  md += `**Version:** 1.0 (Free - No API Key)\n`;
  md += `**Stack:** React + Tailwind CSS\n`;
  md += `**Generated:** ${new Date().toLocaleString()}\n`;

  return md;
}

// ─────────────────────────────────────────
// SAVE
// ─────────────────────────────────────────
function saveDesignSystem(content, outputDir, url) {
  const domain = new URL(url).hostname.replace('www.', '').replace(/\./g, '-');
  const filename = `DESIGN_SYSTEM_${domain.toUpperCase()}.md`;
  const filepath = path.join(outputDir, filename);

  fs.writeFileSync(filepath, content, 'utf8');
  return filepath;
}

// ─────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────
async function main() {
  console.log('\n\x1b[35m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m');
  console.log('\x1b[35m  🔍 DESIGN SYSTEM GENERATOR (Free)\x1b[0m');
  console.log('\x1b[35m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m\n');

  const args = process.argv.slice(2);
  const url = args[0];
  const outputFlag = args.indexOf('--output');
  const outputDir = outputFlag !== -1 ? args[outputFlag + 1] : process.cwd();

  if (!url) {
    error('URL missing!');
    console.log('\nUsage:');
    console.log('  node analyze-standalone.js https://www.example.com');
    console.log('  node analyze-standalone.js https://www.example.com --output ./my-project\n');
    process.exit(1);
  }

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  try {
    console.log('\x1b[33mSTEP 1/2: Scraping website...\x1b[0m');
    const scrapedData = await scrapeSite(url);

    console.log('\n\x1b[33mSTEP 2/2: Generating Design System...\x1b[0m');
    const designSystemContent = generateDesignSystem(url, scrapedData);

    console.log('\n\x1b[33mSTEP 3/2: Saving file...\x1b[0m');
    const filepath = saveDesignSystem(designSystemContent, outputDir, url);

    console.log('\n\x1b[32m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m');
    console.log('\x1b[32m  ✅ DESIGN SYSTEM GENERATED!\x1b[0m');
    console.log('\x1b[32m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m');
    console.log(`\n  📄 File saved: \x1b[36m${filepath}\x1b[0m\n`);
    console.log('  Next steps:\n');
    console.log('  1. Open and review the file');
    console.log('  2. Add it to your React project folder');
    console.log('  3. Share with Claude Code / Gemini to develop\n');

  } catch (err) {
    error(`Error: ${err.message}`);
    console.error(err);
    process.exit(1);
  }
}

main();
