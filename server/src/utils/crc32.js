const fs = require('fs');
const zlib = require('zlib');

/**
 * Calculate CRC32 checksum of a file
 * @param {string} filePath - Path to the file
 * @returns {Promise<string>} CRC32 checksum as hex string
 */
async function calculateFileCrc32(filePath) {
  return new Promise((resolve, reject) => {
    const readStream = fs.createReadStream(filePath);
    let crc = 0;

    readStream.on('data', (chunk) => {
      crc = zlib.crc32(chunk, crc);
    });

    readStream.on('end', () => {
      // Convert to unsigned 32-bit integer and then to hex string
      const crcHex = (crc >>> 0).toString(16).toUpperCase().padStart(8, '0');
      resolve(crcHex);
    });

    readStream.on('error', (err) => {
      reject(err);
    });
  });
}

module.exports = {
  calculateFileCrc32
};
