const opentype = require('opentype.js');
const fontkit = require('fontkit');
const fs = require('fs').promises;
const path = require('path');

/**
 * Extract font names from TTC file
 * @param {string} filePath - Path to the TTC file
 * @returns {Promise<{names: string[], mainName: string}>} Font names and main name
 */
async function extractTTCFontNames(filePath) {
  try {
    const ttc = fontkit.openSync(filePath);

    // TTC files contain a collection of fonts
    if (ttc.fonts && ttc.fonts.length > 0) {
      const fontNames = [];

      for (let i = 0; i < ttc.fonts.length; i++) {
        const font = ttc.fonts[i];
        const name = font.fullName || font.familyName || font.postscriptName || `Font ${i + 1}`;
        fontNames.push(name);
      }

      // Return all names with the first one as main
      return {
        names: fontNames,
        mainName: fontNames[0]
      };
    }

    // If it's not actually a collection, try as single font
    const name = ttc.fullName || ttc.familyName || ttc.postscriptName;
    if (name) {
      return { names: [name], mainName: name };
    }

    throw new Error('No font names found in TTC');
  } catch (error) {
    console.error(`Error extracting TTC font names from ${filePath}:`, error.message);
    const basename = path.basename(filePath, '.ttc');
    return { names: [basename], mainName: basename };
  }
}

/**
 * Extract font name from font file
 * @param {string} filePath - Path to the font file
 * @returns {Promise<string>} Font name or filename as fallback
 */
async function extractFontName(filePath) {
  try {
    const ext = path.extname(filePath).toLowerCase();

    // Handle TTC files with fontkit
    if (ext === '.ttc') {
      console.log(`TTC file detected: ${filePath}, extracting font names...`);
      const { mainName } = await extractTTCFontNames(filePath);
      console.log(`TTC main font name: ${mainName}`);
      return mainName;
    }

    // Handle TTF/OTF with opentype.js (faster for single fonts)
    const buffer = await fs.readFile(filePath);
    const font = opentype.parse(buffer.buffer);
    const names = font.names;

    // Preferred order: Full Font Name > Font Family > PostScript Name
    const fontName =
      names.fullName?.en ||
      names.fontFamily?.en ||
      names.postScriptName?.en ||
      names.fullName ||
      names.fontFamily ||
      names.postScriptName;

    if (fontName) {
      return fontName;
    }

    // Fallback to filename without extension
    return path.basename(filePath, path.extname(filePath));
  } catch (error) {
    console.error(`Error parsing font ${filePath}:`, error.message);
    // Fallback to filename without extension
    return path.basename(filePath, path.extname(filePath));
  }
}

module.exports = {
  extractFontName,
  extractTTCFontNames
};