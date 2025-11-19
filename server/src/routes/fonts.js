const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const os = require('os');
const AdmZip = require('adm-zip');
const { Font, User } = require('../models');
const { verifyToken } = require('../middleware/auth');
const { extractFontName, extractTTCFontNames } = require('../utils/fontParser');
const { calculateFileCrc32 } = require('../utils/crc32');
const { extractTTCFont } = require('../utils/ttcExtractor');
const router = express.Router();

// Get fonts service directory
const getFontsDir = () => {
  const defaultDir = path.resolve(process.cwd(), 'fonts');
  return process.env.FONTS_DIR ? path.resolve(process.env.FONTS_DIR) : defaultDir;
};

// Ensure fonts directory exists
const ensureFontsDir = async () => {
  const fontsDir = getFontsDir();
  try {
    await fs.access(fontsDir);
  } catch (error) {
    await fs.mkdir(fontsDir, { recursive: true });
    console.log(`Created fonts directory: ${fontsDir}`);
  }
};

// Get temp directory
const getTempDir = () => {
  return path.join(os.tmpdir(), 'fontmanager-temp');
};

// Ensure temp directory exists
const ensureTempDir = async () => {
  const tempDir = getTempDir();
  try {
    await fs.access(tempDir);
  } catch (error) {
    await fs.mkdir(tempDir, { recursive: true });
    console.log(`Created temp directory: ${tempDir}`);
  }
};

// Multer configuration - upload to temp directory first
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const tempDir = getTempDir();
    await ensureTempDir();
    cb(null, tempDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedExtensions = ['.ttf', '.otf', '.ttc'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid font file format'), false);
  }
};

// ZIP file filter
const zipFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();

  if (ext === '.zip') {
    cb(null, true);
  } else {
    cb(new Error('Only ZIP files are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB
});

// ZIP upload configuration
const zipUpload = multer({
  storage,
  fileFilter: zipFileFilter,
  limits: { fileSize: 500 * 1024 * 1024 } // 500MB for ZIP files
});

// Move file from temp to service directory
const moveFileToService = async (tempPath, fileName) => {
  const fontsDir = getFontsDir();
  await ensureFontsDir();

  const destPath = path.join(fontsDir, fileName);

  try {
    // Try to rename (move) first
    await fs.rename(tempPath, destPath);
  } catch (error) {
    // If rename fails (e.g., different filesystems), copy and delete
    const tempData = await fs.readFile(tempPath);
    await fs.writeFile(destPath, tempData);
    await fs.unlink(tempPath);
  }

  return destPath;
};

// Clean up temp files older than 1 hour
const cleanupTempFiles = async () => {
  try {
    const tempDir = getTempDir();
    const files = await fs.readdir(tempDir);
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;

    for (const file of files) {
      const filePath = path.join(tempDir, file);
      const stats = await fs.stat(filePath);

      if (now - stats.mtimeMs > oneHour) {
        await fs.unlink(filePath);
        console.log(`Deleted old temp file: ${file}`);
      }
    }
  } catch (error) {
    console.error('Error cleaning up temp files:', error);
  }
};

// Schedule cleanup every hour
setInterval(cleanupTempFiles, 60 * 60 * 1000);

// 폰트 목록 조회
router.get('/', verifyToken, async (req, res) => {
  try {
    // 페이징 파라미터
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 15;
    const offset = (page - 1) * limit;

    // 검색 및 필터링 파라미터
    const search = req.query.search || '';
    const format = req.query.format || '';
    const sortField = req.query.sortField || 'uploadedAt';
    const sortOrder = req.query.sortOrder || 'DESC';

    // Where 조건 생성
    const { Op } = require('sequelize');
    const where = {};

    // 검색어가 있으면 이름으로 필터링
    if (search) {
      where.name = {
        [Op.iLike]: `%${search}%`
      };
    }

    // 포맷 필터가 있으면 적용
    if (format) {
      where.fontFormats = {
        [Op.contains]: [format.toLowerCase()]
      };
    }

    // 필터링된 개수 조회
    const totalCount = await Font.count({ where });

    // 필터링된 파일 크기 합계 조회
    const totalSizeResult = await Font.sum('fileSize', { where });
    const totalFileSize = totalSizeResult || 0;

    // 정렬 필드 매핑
    let orderField = sortField;
    if (sortField === 'format') {
      orderField = 'fontFormats';
    } else if (sortField === 'uploader') {
      // uploader는 join된 테이블이므로 다르게 처리
      orderField = [{ model: User, as: 'uploader' }, 'name'];
    }

    // 페이징된 폰트 목록 조회
    const fonts = await Font.findAll({
      where,
      include: [{
        model: User,
        as: 'uploader',
        attributes: ['id', 'name', 'email']
      }],
      order: sortField === 'uploader'
        ? [[{ model: User, as: 'uploader' }, 'name', sortOrder]]
        : [[orderField, sortOrder]],
      limit,
      offset
    });

    // 페이징 정보 계산
    const totalPages = Math.ceil(totalCount / limit);

    res.json({
      fonts,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems: totalCount,
        itemsPerPage: limit,
        hasNext: page < totalPages,
        hasPrev: page > 1
      },
      totalFileSize
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 폰트 상세 정보
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const font = await Font.findByPk(req.params.id, {
      include: [{
        model: User,
        as: 'uploader',
        attributes: ['id', 'name', 'email']
      }]
    });

    if (!font) {
      return res.status(404).json({ error: 'Font not found' });
    }

    // Convert to plain object
    const fontData = font.toJSON();

    // If it's a TTC file, extract all font names
    if (fontData.fontFormats && fontData.fontFormats.includes('ttc')) {
      try {
        const { names } = await extractTTCFontNames(fontData.filePath);
        fontData.ttcFontNames = names;
      } catch (error) {
        console.error('Error extracting TTC font names:', error);
        fontData.ttcFontNames = [fontData.name]; // Fallback to main name
      }
    }

    res.json({ font: fontData });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 폰트 미리보기 (메타데이터 추출 및 중복 확인) - 임시 디렉토리에 업로드
router.post('/preview', verifyToken, upload.single('font'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileStats = await fs.stat(req.file.path);
    const ext = path.extname(req.file.originalname).toLowerCase();

    // Calculate CRC32 checksum
    const fileCrc32 = await calculateFileCrc32(req.file.path);

    // Check if font with same CRC already exists
    const existingFont = await Font.findOne({ where: { fileCrc32 } });

    // Extract font name from the font file
    const fontName = await extractFontName(req.file.path);

    const preview = {
      fontName,
      fileName: req.file.filename,
      tempPath: req.file.path,
      fileSize: fileStats.size,
      fileCrc32,
      fontFormats: [ext.substring(1)],
      isDuplicate: !!existingFont,
      existingFont: existingFont ? {
        id: existingFont.id,
        name: existingFont.name,
        fileName: existingFont.fileName
      } : null
    };

    res.json(preview);
  } catch (error) {
    // Clean up uploaded file on error
    if (req.file && req.file.path) {
      try {
        await fs.unlink(req.file.path);
      } catch (unlinkError) {
        console.error('Failed to delete temp file:', unlinkError);
      }
    }
    res.status(500).json({ error: error.message });
  }
});

// 폰트 업로드 확정 - 임시 디렉토리에서 서비스 디렉토리로 이동
router.post('/confirm', verifyToken, async (req, res) => {
  try {
    const { tempPath, fontName, fileCrc32 } = req.body;

    if (!tempPath || !fontName || !fileCrc32) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verify temp file exists
    try {
      await fs.access(tempPath);
    } catch (error) {
      return res.status(404).json({ error: 'Temp file not found. Please upload again.' });
    }

    const fileStats = await fs.stat(tempPath);
    const fileName = path.basename(tempPath);
    const ext = path.extname(fileName).toLowerCase();

    // Double-check for duplicates
    const existingFont = await Font.findOne({ where: { fileCrc32 } });
    if (existingFont) {
      // Delete the temp file
      await fs.unlink(tempPath);
      return res.status(409).json({
        error: 'Font file already exists',
        existingFont: {
          id: existingFont.id,
          name: existingFont.name,
          fileName: existingFont.fileName
        }
      });
    }

    // Move file from temp to service directory
    const servicePath = await moveFileToService(tempPath, fileName);

    // Create database entry with service path
    const font = await Font.create({
      name: fontName,
      fileName,
      filePath: servicePath,
      fileSize: fileStats.size,
      fileCrc32,
      fontFormats: [ext.substring(1)],
      uploadedBy: req.user.id
    });

    res.status(201).json({
      font,
      message: 'Font successfully uploaded and registered'
    });
  } catch (error) {
    console.error('Error confirming font upload:', error);
    res.status(500).json({ error: error.message });
  }
});

// 폰트 업로드 취소 (임시 파일 삭제)
router.delete('/preview/:fileName', verifyToken, async (req, res) => {
  try {
    const tempDir = getTempDir();
    const tempPath = path.join(tempDir, req.params.fileName);

    // Only delete if file exists and is in the temp directory
    if (tempPath.startsWith(tempDir)) {
      try {
        await fs.access(tempPath);
        await fs.unlink(tempPath);
        res.json({ message: 'Temp file deleted' });
      } catch (error) {
        // File doesn't exist or already deleted
        res.json({ message: 'Temp file already deleted or not found' });
      }
    } else {
      res.status(400).json({ error: 'Invalid file path' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 폰트 업로드 (레거시 - 직접 업로드)
router.post('/', verifyToken, upload.single('font'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileStats = await fs.stat(req.file.path);
    const ext = path.extname(req.file.originalname).toLowerCase();

    // Calculate CRC32 checksum
    const fileCrc32 = await calculateFileCrc32(req.file.path);

    // Check if font with same CRC already exists
    const existingFont = await Font.findOne({ where: { fileCrc32 } });
    if (existingFont) {
      // Delete the uploaded file since it's a duplicate
      await fs.unlink(req.file.path);
      return res.status(409).json({
        error: 'Font file already exists',
        existingFont: {
          id: existingFont.id,
          name: existingFont.name,
          fileName: existingFont.fileName
        }
      });
    }

    // Extract font name from the font file
    let fontName;
    if (req.body.name) {
      // Use provided name if available
      fontName = req.body.name;
    } else {
      // Extract font name from font file metadata
      fontName = await extractFontName(req.file.path);
    }

    // Move file from temp to service directory
    const servicePath = await moveFileToService(req.file.path, req.file.filename);

    const font = await Font.create({
      name: fontName,
      fileName: req.file.filename,
      filePath: servicePath,
      fileSize: fileStats.size,
      fileCrc32: fileCrc32,
      fontFormats: [ext.substring(1)],
      uploadedBy: req.user.id
    });

    res.status(201).json({ font });
  } catch (error) {
    // Clean up uploaded file if database save fails
    if (req.file && req.file.path) {
      try {
        await fs.unlink(req.file.path);
      } catch (unlinkError) {
        console.error('Failed to delete uploaded file:', unlinkError);
      }
    }
    res.status(500).json({ error: error.message });
  }
});

// TTC 파일에서 개별 폰트 추출 (미리보기용)
router.get('/:id/ttc/:index', verifyToken, async (req, res) => {
  try {
    const font = await Font.findByPk(req.params.id);

    if (!font) {
      return res.status(404).json({ error: 'Font not found' });
    }

    // Check if file exists
    try {
      await fs.access(font.filePath);
    } catch (error) {
      return res.status(404).json({ error: 'Font file not found on server' });
    }

    // Check if it's a TTC file
    const ext = path.extname(font.filePath).toLowerCase();
    if (ext !== '.ttc') {
      return res.status(400).json({ error: 'Not a TTC file' });
    }

    const index = parseInt(req.params.index, 10);
    if (isNaN(index) || index < 0) {
      return res.status(400).json({ error: 'Invalid font index' });
    }

    // Extract the specific font from TTC
    const ttfBuffer = await extractTTCFont(font.filePath, index);

    // Send as TTF
    res.setHeader('Content-Type', 'font/ttf');
    res.setHeader('Content-Length', ttfBuffer.length);
    res.send(ttfBuffer);

  } catch (error) {
    console.error('Error extracting TTC font:', error);
    res.status(500).json({ error: error.message });
  }
});

// 폰트 다운로드 (원본 파일 - TTC는 그대로 TTC로)
router.get('/:id/download', verifyToken, async (req, res) => {
  try {
    const font = await Font.findByPk(req.params.id);

    if (!font) {
      return res.status(404).json({ error: 'Font not found' });
    }

    // Check if file exists
    try {
      await fs.access(font.filePath);
    } catch (error) {
      return res.status(404).json({ error: 'Font file not found on server' });
    }

    // Always download the original file
    res.download(font.filePath, font.fileName);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 폰트 삭제
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const font = await Font.findByPk(req.params.id);

    if (!font) {
      return res.status(404).json({ error: 'Font not found' });
    }

    // 파일 삭제
    try {
      await fs.access(font.filePath);
      await fs.unlink(font.filePath);
    } catch (error) {
      console.error('Failed to delete font file:', error);
      // Continue even if file deletion fails
    }

    // DB에서 삭제
    await font.destroy();

    res.json({ message: 'Font deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ZIP 파일로 대량 폰트 업로드
router.post('/upload-zip', verifyToken, zipUpload.single('zipFile'), async (req, res) => {
  const uploadedFonts = [];
  const failedFonts = [];
  const duplicateFonts = [];
  let tempExtractDir = null;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No ZIP file uploaded' });
    }

    // ZIP 파일 압축 해제
    const zip = new AdmZip(req.file.path);
    const tempDir = getTempDir();
    tempExtractDir = path.join(tempDir, `extract-${Date.now()}`);

    // 압축 해제 디렉토리 생성
    await fs.mkdir(tempExtractDir, { recursive: true });

    // ZIP 파일 압축 해제
    zip.extractAllTo(tempExtractDir, true);

    // 압축 해제된 파일 목록 가져오기
    const extractedFiles = [];

    const walkDirectory = async (dir) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          // 하위 디렉토리 재귀적으로 탐색
          await walkDirectory(fullPath);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();

          // 폰트 파일인지 확인
          if (['.ttf', '.otf', '.ttc'].includes(ext)) {
            extractedFiles.push(fullPath);
          }
        }
      }
    };

    await walkDirectory(tempExtractDir);

    if (extractedFiles.length === 0) {
      // 업로드된 ZIP 파일 삭제
      await fs.unlink(req.file.path);
      // 임시 압축 해제 디렉토리 삭제
      if (tempExtractDir) {
        try {
          await fs.rm(tempExtractDir, { recursive: true, force: true });
        } catch (error) {
          console.error('Failed to delete temp extract directory:', error);
        }
      }
      return res.status(400).json({ error: 'No font files found in the ZIP file' });
    }

    // 각 폰트 파일 처리
    for (const fontFilePath of extractedFiles) {
      const originalFileName = path.basename(fontFilePath);

      try {
        const fileStats = await fs.stat(fontFilePath);
        const ext = path.extname(originalFileName).toLowerCase();

        // CRC32 체크섬 계산
        const fileCrc32 = await calculateFileCrc32(fontFilePath);

        // 중복 체크
        const existingFont = await Font.findOne({ where: { fileCrc32 } });
        if (existingFont) {
          duplicateFonts.push({
            fileName: originalFileName,
            existingFont: {
              id: existingFont.id,
              name: existingFont.name,
              fileName: existingFont.fileName
            }
          });
          continue;
        }

        // 폰트 이름 추출
        let fontName;
        try {
          fontName = await extractFontName(fontFilePath);
        } catch (error) {
          console.error(`Failed to extract font name from ${originalFileName}:`, error);
          fontName = path.basename(originalFileName, ext);
        }

        // 고유한 파일명 생성
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const newFileName = uniqueSuffix + ext;

        // 서비스 디렉토리로 파일 이동
        const servicePath = await moveFileToService(fontFilePath, newFileName);

        // 데이터베이스에 저장
        const font = await Font.create({
          name: fontName,
          fileName: newFileName,
          filePath: servicePath,
          fileSize: fileStats.size,
          fileCrc32: fileCrc32,
          fontFormats: [ext.substring(1)],
          uploadedBy: req.user.id
        });

        uploadedFonts.push({
          id: font.id,
          name: font.name,
          fileName: originalFileName,
          savedAs: newFileName
        });

      } catch (error) {
        console.error(`Failed to process font ${originalFileName}:`, error);
        failedFonts.push({
          fileName: originalFileName,
          error: error.message
        });
      }
    }

    // 업로드된 ZIP 파일 삭제
    await fs.unlink(req.file.path);

    // 임시 압축 해제 디렉토리 삭제
    if (tempExtractDir) {
      try {
        await fs.rm(tempExtractDir, { recursive: true, force: true });
      } catch (error) {
        console.error('Failed to delete temp extract directory:', error);
      }
    }

    // 결과 반환
    res.status(201).json({
      message: 'ZIP file processed',
      summary: {
        total: extractedFiles.length,
        uploaded: uploadedFonts.length,
        duplicates: duplicateFonts.length,
        failed: failedFonts.length
      },
      uploadedFonts,
      duplicateFonts,
      failedFonts
    });

  } catch (error) {
    console.error('Error processing ZIP file:', error);

    // 에러 발생 시 정리
    if (req.file && req.file.path) {
      try {
        await fs.unlink(req.file.path);
      } catch (unlinkError) {
        console.error('Failed to delete ZIP file:', unlinkError);
      }
    }

    if (tempExtractDir) {
      try {
        await fs.rm(tempExtractDir, { recursive: true, force: true });
      } catch (rmError) {
        console.error('Failed to delete temp extract directory:', rmError);
      }
    }

    res.status(500).json({ error: error.message });
  }
});

module.exports = router;