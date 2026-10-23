import fs from "fs";

const indexHtml = fs.readFileSync("index.html", "utf-8");
const jsFiles = [
  "js/app.js",
  "js/dashboard.js",
  "js/orders.js",
  "js/inventory.js",
  "js/invoicing.js",
  "js/dealers.js",
  "js/salesCalendar.js",
  "js/monthlyReport.js",
  "js/rates.js",
  "js/calculator.js",
  "js/assistant.js",
  "js/whatsapp.js",
  "js/license.js"
];

const idRegex = /document\.getElementById\(['"`]([^'"`$]+)['"`]\)/g;

jsFiles.forEach(file => {
  const content = fs.readFileSync(file, "utf-8");
  let match;
  const missing = [];
  while ((match = idRegex.exec(content)) !== null) {
    const id = match[1];
    if (!indexHtml.includes(`id="${id}"`) && !indexHtml.includes(`id='${id}'`)) {
      missing.push(id);
    }
  }
  if (missing.length > 0) {
    console.log(`Missing IDs in ${file}:`, [...new Set(missing)]);
  } else {
    console.log(`✅ ${file}: All IDs present in index.html`);
  }
});
