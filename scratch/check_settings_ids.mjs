import fs from "fs";

const settingsJs = fs.readFileSync("js/settings.js", "utf-8");
const indexHtml = fs.readFileSync("index.html", "utf-8");

const idRegex = /document\.getElementById\(['"`]([^'"`]+)['"`]\)/g;
const ids = new Set();
let match;
while ((match = idRegex.exec(settingsJs)) !== null) {
  ids.add(match[1]);
}

console.log("Total unique IDs queried in settings.js:", ids.size);
const missing = [];
ids.forEach(id => {
  if (!indexHtml.includes(`id="${id}"`) && !indexHtml.includes(`id='${id}'`)) {
    missing.push(id);
  }
});

console.log("IDs not found in static index.html:", missing);
