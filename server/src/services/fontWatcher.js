const chokidar = require('chokidar');
const cron = require('node-cron');
const path = require('path');
const fs = require('fs').promises;
const { Font } = require('../models');
const { extractFontName } = require('../utils/fontParser');
const { calculateFileCrc32 } = require('../utils/crc32');

class FontWatcher {
  constructor(fontsDir) {
    const defaultDir = path.resolve(process.cwd(), 'fonts');
    this.fontsDir = fontsDir ? path.resolve(fontsDir) : (process.env.FONTS_DIR ? path.resolve(process.env.FONTS_DIR) : defaultDir);
    this.watcher = null;
  }

  // 파일 시스템의 폰트와 DB 동기화
  async syncFonts() {
    console.log('Syncing fonts with database...');

    try {
      const files = await fs.readdir(this.fontsDir);
      const fontFiles = files.filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.ttf', '.otf', '.ttc'].includes(ext);
      });

      // DB의 모든 폰트 조회
      const dbFonts = await Font.findAll();
      const dbFileNames = new Set(dbFonts.map(f => f.fileName));

      // 파일 시스템에는 있지만 DB에 없는 파일 추가
      for (const file of fontFiles) {
        if (!dbFileNames.has(file)) {
          const filePath = path.join(this.fontsDir, file);
          const stats = await fs.stat(filePath);
          const ext = path.extname(file).toLowerCase();

          // Calculate CRC32
          const fileCrc32 = await calculateFileCrc32(filePath);

          // Check if font with same CRC already exists
          const existingFont = await Font.findOne({ where: { fileCrc32 } });
          if (existingFont) {
            console.log(`Skipping duplicate font (same CRC): ${file} (duplicate of ${existingFont.fileName})`);
            continue;
          }

          // Extract font name from font file
          const fontName = await extractFontName(filePath);

          await Font.create({
            name: fontName,
            fileName: file,
            filePath: filePath,
            fileSize: stats.size,
            fileCrc32: fileCrc32,
            fontFormats: [ext.substring(1)],
            uploadedBy: null // 시스템에 의해 추가됨
          });

          console.log(`Added font: ${fontName} (${file}) [CRC: ${fileCrc32}]`);
        }
      }

      // Create fileNameSet for checking file existence
      const fileNameSet = new Set(fontFiles);

      // Update CRC for existing fonts that don't have it
      for (const dbFont of dbFonts) {
        if (!dbFont.fileCrc32 && fileNameSet.has(dbFont.fileName)) {
          try {
            const fileCrc32 = await calculateFileCrc32(dbFont.filePath);
            await dbFont.update({ fileCrc32 });
            console.log(`Updated CRC for font: ${dbFont.fileName} [CRC: ${fileCrc32}]`);
          } catch (error) {
            console.error(`Failed to update CRC for ${dbFont.fileName}:`, error.message);
          }
        }
      }

      // DB에는 있지만 파일 시스템에 없는 항목 삭제
      for (const dbFont of dbFonts) {
        if (!fileNameSet.has(dbFont.fileName)) {
          await dbFont.destroy();
          console.log(`Removed font from DB: ${dbFont.fileName}`);
        }
      }

      console.log('Font sync completed');
    } catch (error) {
      console.error('Error syncing fonts:', error);
    }
  }

  // 실시간 파일 감시 시작
  startWatching() {
    this.watcher = chokidar.watch(this.fontsDir, {
      ignored: /(^|[\/\\])\../, // 숨김 파일 무시
      persistent: true,
      ignoreInitial: true
    });

    this.watcher
      .on('add', async (filePath) => {
        console.log(`Font file added: ${filePath}`);
        await this.syncFonts();
      })
      .on('unlink', async (filePath) => {
        console.log(`Font file removed: ${filePath}`);
        await this.syncFonts();
      });

    console.log(`Watching fonts directory: ${this.fontsDir}`);
  }

  // 10분 간격으로 동기화 스케줄링
  startScheduledSync() {
    // 10분마다 실행 (cron: 매 10분마다)
    cron.schedule('*/10 * * * *', () => {
      console.log('Running scheduled font sync...');
      this.syncFonts();
    });

    console.log('Scheduled font sync started (every 10 minutes)');
  }

  // 감시 중지
  stopWatching() {
    if (this.watcher) {
      this.watcher.close();
      console.log('Font watcher stopped');
    }
  }

  // 초기화 및 시작
  async initialize() {
    // 초기 동기화
    await this.syncFonts();

    // 실시간 감시 시작
    this.startWatching();

    // 스케줄링 시작
    this.startScheduledSync();
  }
}

module.exports = FontWatcher;