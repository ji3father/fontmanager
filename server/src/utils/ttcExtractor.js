const fs = require('fs').promises;
const fontkit = require('fontkit');

/**
 * Extract a single font from TTC collection as a standalone TTF buffer
 * @param {string} ttcFilePath - Path to the TTC file
 * @param {number} fontIndex - Index of the font to extract (0-based)
 * @returns {Promise<Buffer>} - Standalone TTF font buffer
 */
async function extractTTCFont(ttcFilePath, fontIndex) {
  try {
    // Read the entire TTC file
    const ttcBuffer = await fs.readFile(ttcFilePath);

    // Parse TTC header
    const dataView = new DataView(ttcBuffer.buffer, ttcBuffer.byteOffset, ttcBuffer.byteLength);

    // Check TTC signature
    const tag = String.fromCharCode(
      dataView.getUint8(0),
      dataView.getUint8(1),
      dataView.getUint8(2),
      dataView.getUint8(3)
    );

    if (tag !== 'ttcf') {
      throw new Error('Not a valid TTC file');
    }

    // Read TTC header
    const version = dataView.getUint32(4, false); // Big-endian
    const numFonts = dataView.getUint32(8, false);

    if (fontIndex < 0 || fontIndex >= numFonts) {
      throw new Error(`Invalid font index ${fontIndex}. TTC contains ${numFonts} fonts.`);
    }

    // Get offset for the requested font
    const fontOffset = dataView.getUint32(12 + (fontIndex * 4), false);

    // Read font's table directory at this offset
    const sfntVersion = dataView.getUint32(fontOffset, false);
    const numTables = dataView.getUint16(fontOffset + 4, false);
    const searchRange = dataView.getUint16(fontOffset + 6, false);
    const entrySelector = dataView.getUint16(fontOffset + 8, false);
    const rangeShift = dataView.getUint16(fontOffset + 10, false);

    console.log(`Extracting font ${fontIndex}: numTables=${numTables}, sfntVersion=0x${sfntVersion.toString(16)}`);

    // Calculate sizes
    const offsetTableSize = 12; // sfntVersion + numTables + searchRange + entrySelector + rangeShift
    const tableRecordSize = 16; // tag + checksum + offset + length
    const tableDirectorySize = offsetTableSize + (numTables * tableRecordSize);

    // Read all table records to find total data size needed
    const tableRecords = [];
    let totalDataSize = 0;

    for (let i = 0; i < numTables; i++) {
      const recordOffset = fontOffset + offsetTableSize + (i * tableRecordSize);

      const tag = String.fromCharCode(
        dataView.getUint8(recordOffset),
        dataView.getUint8(recordOffset + 1),
        dataView.getUint8(recordOffset + 2),
        dataView.getUint8(recordOffset + 3)
      );
      const checksum = dataView.getUint32(recordOffset + 4, false);
      const tableOffset = dataView.getUint32(recordOffset + 8, false);
      const tableLength = dataView.getUint32(recordOffset + 12, false);

      tableRecords.push({ tag, checksum, offset: tableOffset, length: tableLength });

      // Calculate padded length (tables are 4-byte aligned)
      const paddedLength = Math.ceil(tableLength / 4) * 4;
      totalDataSize += paddedLength;
    }

    // Create new buffer for standalone font
    const standaloneFontSize = tableDirectorySize + totalDataSize;
    const standaloneBuffer = Buffer.alloc(standaloneFontSize);

    // Write offset table header
    standaloneBuffer.writeUInt32BE(sfntVersion, 0);
    standaloneBuffer.writeUInt16BE(numTables, 4);
    standaloneBuffer.writeUInt16BE(searchRange, 6);
    standaloneBuffer.writeUInt16BE(entrySelector, 8);
    standaloneBuffer.writeUInt16BE(rangeShift, 10);

    // Write table records and data
    let currentDataOffset = tableDirectorySize;

    for (let i = 0; i < numTables; i++) {
      const record = tableRecords[i];
      const recordOffset = offsetTableSize + (i * tableRecordSize);

      // Write table record
      standaloneBuffer.write(record.tag, recordOffset, 'ascii');
      standaloneBuffer.writeUInt32BE(record.checksum, recordOffset + 4);
      standaloneBuffer.writeUInt32BE(currentDataOffset, recordOffset + 8); // New offset
      standaloneBuffer.writeUInt32BE(record.length, recordOffset + 12);

      // Copy table data from original TTC
      ttcBuffer.copy(
        standaloneBuffer,
        currentDataOffset,
        record.offset,
        record.offset + record.length
      );

      // Move to next 4-byte aligned position
      currentDataOffset += Math.ceil(record.length / 4) * 4;
    }

    return standaloneBuffer;

  } catch (error) {
    console.error(`Error extracting font from TTC:`, error);
    throw error;
  }
}

/**
 * Check if a file is a TTC collection
 * @param {string} filePath - Path to the font file
 * @returns {Promise<boolean>}
 */
async function isTTCFile(filePath) {
  try {
    const buffer = await fs.readFile(filePath, { encoding: null, flag: 'r' });
    if (buffer.length < 4) return false;

    const tag = buffer.toString('ascii', 0, 4);
    return tag === 'ttcf';
  } catch (error) {
    return false;
  }
}

module.exports = {
  extractTTCFont,
  isTTCFile
};
