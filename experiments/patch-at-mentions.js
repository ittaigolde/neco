const fs = require('fs');
const path = require('path');

const localCliDir = path.join(__dirname, 'local-gemini-cli');

function patchAll() {
  const files = fs.readdirSync(localCliDir);
  for (const file of files) {
    if (file.startsWith('interactiveCli-') && file.endsWith('.js')) {
      const filePath = path.join(localCliDir, file);
      let content = fs.readFileSync(filePath, 'utf8');
      
      const pathMatch = content.match(/import \* as (path\d+) from "node:path"/);
      if (!pathMatch) {
        console.log(`Could not find path import in ${file}`);
        continue;
      }
      const pathVar = pathMatch[1];

      const patchCode = `
        const _fs = require('node:fs');
        const customSuggestions = [];
        const _home = homedir();
        if (!currentPattern || ".." .startsWith(currentPattern)) {
          customSuggestions.push({ label: "../", value: "../" });
        }
        if (!currentPattern || "downloads" .startsWith(currentPattern.toLowerCase())) {
          customSuggestions.push({ label: "Downloads/", value: escapePath(${pathVar}.join(_home, "Downloads") + "/") });
        }
        if (!currentPattern || "screenshots" .startsWith(currentPattern.toLowerCase())) {
           const onedrivePath = ${pathVar}.join(_home, "OneDrive", "Pictures", "Screenshots");
           const screenshotsPath = _fs.existsSync(onedrivePath) ? onedrivePath : ${pathVar}.join(_home, "Pictures", "Screenshots");
           customSuggestions.push({ label: "Screenshots/", value: escapePath(screenshotsPath + "/") });
        }

        let pathSuggestions = [];
        try {
          const rawPathSuggestions = await resolvePathCompletions(currentPattern || "", cwdRealpath, controller.signal);
          pathSuggestions = rawPathSuggestions.map(s => ({
            ...s,
            value: escapePath(s.value)
          }));
        } catch (e) {
          // ignore path resolution errors
        }

        const combinedSuggestions = [
          ...customSuggestions,
          ...agentSuggestions,
          ...fileSuggestions,
          ...resourceSuggestions,
          ...pathSuggestions
        ];
`;

      const targetString = `        const combinedSuggestions = [
          ...agentSuggestions,
          ...fileSuggestions,
          ...resourceSuggestions
        ];`;

      if (content.includes(targetString)) {
        const patchedContent = content.replace(targetString, patchCode);
        fs.writeFileSync(filePath, patchedContent);
        console.log(`Successfully applied live-traversal patch to ${file} using ${pathVar}`);
      } else {
        console.log(`Could not find target block in ${file}`);
      }
    }
  }
}

patchAll();
