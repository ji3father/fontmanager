const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { ClientVersion, User } = require('../models');
const { verifyToken } = require('../middleware/auth');

// Get client builds directory
const getClientBuildsDir = () => {
  const dir = process.env.CLIENT_BUILDS_DIR || './client-builds';
  return path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
};

// Ensure client builds directory exists
const ensureClientBuildsDir = async () => {
  const dir = getClientBuildsDir();
  try {
    await fs.access(dir);
  } catch (error) {
    await fs.mkdir(dir, { recursive: true });
  }
};

// Configure multer for client build uploads
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const dir = getClientBuildsDir();
    await ensureClientBuildsDir();
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const version = req.body.version;
    const ext = path.extname(file.originalname);
    const timestamp = Date.now();
    cb(null, `FontManagerClient-${version}-${timestamp}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024 // 100MB max file size
  },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = ['.exe', '.msi', '.zip'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExtensions.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only .exe, .msi, and .zip files are allowed'));
    }
  }
});

// Compare semantic versions
const compareVersions = (v1, v2) => {
  const parts1 = v1.split('.').map(Number);
  const parts2 = v2.split('.').map(Number);

  for (let i = 0; i < 3; i++) {
    if (parts1[i] > parts2[i]) return 1;
    if (parts1[i] < parts2[i]) return -1;
  }
  return 0;
};

// GET /api/versions/latest - Get latest client version info
router.get('/latest', async (req, res) => {
  try {
    const latestVersion = await ClientVersion.findOne({
      where: { isLatest: true },
      include: [{
        model: User,
        as: 'uploader',
        attributes: ['id', 'username', 'name']
      }]
    });

    if (!latestVersion) {
      return res.status(404).json({ error: 'No client version available' });
    }

    res.json({
      version: latestVersion.version,
      releaseNotes: latestVersion.releaseNotes,
      fileSize: latestVersion.fileSize,
      releasedAt: latestVersion.releasedAt,
      uploader: latestVersion.uploader
    });
  } catch (error) {
    console.error('Error fetching latest version:', error);
    res.status(500).json({ error: 'Failed to fetch latest version' });
  }
});

// GET /api/versions - List all client versions
router.get('/', verifyToken, async (req, res) => {
  try {
    const versions = await ClientVersion.findAll({
      include: [{
        model: User,
        as: 'uploader',
        attributes: ['id', 'username', 'name']
      }],
      order: [['releasedAt', 'DESC']]
    });

    res.json(versions);
  } catch (error) {
    console.error('Error fetching versions:', error);
    res.status(500).json({ error: 'Failed to fetch versions' });
  }
});

// GET /api/versions/:id/download - Download client build
router.get('/:id/download', async (req, res) => {
  try {
    const version = await ClientVersion.findByPk(req.params.id);

    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }

    const filePath = version.filePath;

    // Check if file exists
    try {
      await fs.access(filePath);
    } catch (error) {
      return res.status(404).json({ error: 'Build file not found' });
    }

    res.download(filePath, version.fileName);
  } catch (error) {
    console.error('Error downloading version:', error);
    res.status(500).json({ error: 'Failed to download version' });
  }
});

// POST /api/versions - Upload new client version
router.post('/', verifyToken, upload.single('client'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { version, releaseNotes } = req.body;

    if (!version) {
      // Clean up uploaded file
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Version is required' });
    }

    // Validate version format (semantic versioning)
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Invalid version format. Use semantic versioning (e.g., 1.0.0)' });
    }

    // Check if version already exists
    const existingVersion = await ClientVersion.findOne({ where: { version } });
    if (existingVersion) {
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Version already exists' });
    }

    // Get file stats
    const stats = await fs.stat(req.file.path);

    // Create new version record
    const newVersion = await ClientVersion.create({
      version,
      fileName: req.file.filename,
      filePath: req.file.path,
      fileSize: stats.size,
      releaseNotes: releaseNotes || '',
      uploadedBy: req.user.id,
      isLatest: false
    });

    // Check if this is the latest version
    const allVersions = await ClientVersion.findAll();
    const isNewest = allVersions.every(v =>
      v.id === newVersion.id || compareVersions(version, v.version) > 0
    );

    if (isNewest) {
      // Unset previous latest
      await ClientVersion.update(
        { isLatest: false },
        { where: { isLatest: true } }
      );

      // Set new latest
      newVersion.isLatest = true;
      await newVersion.save();
    }

    // Fetch with uploader info
    const versionWithUploader = await ClientVersion.findByPk(newVersion.id, {
      include: [{
        model: User,
        as: 'uploader',
        attributes: ['id', 'username', 'name']
      }]
    });

    res.status(201).json(versionWithUploader);
  } catch (error) {
    console.error('Error uploading version:', error);

    // Clean up uploaded file on error
    if (req.file) {
      try {
        await fs.unlink(req.file.path);
      } catch (unlinkError) {
        console.error('Error deleting file:', unlinkError);
      }
    }

    res.status(500).json({ error: 'Failed to upload version' });
  }
});

// DELETE /api/versions/:id - Delete a client version
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const version = await ClientVersion.findByPk(req.params.id);

    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }

    // Prevent deletion of latest version
    if (version.isLatest) {
      return res.status(400).json({ error: 'Cannot delete the latest version' });
    }

    // Delete file
    try {
      await fs.unlink(version.filePath);
    } catch (error) {
      console.error('Error deleting file:', error);
      // Continue even if file deletion fails
    }

    // Delete database record
    await version.destroy();

    res.json({ message: 'Version deleted successfully' });
  } catch (error) {
    console.error('Error deleting version:', error);
    res.status(500).json({ error: 'Failed to delete version' });
  }
});

// PATCH /api/versions/:id/set-latest - Set a version as latest
router.patch('/:id/set-latest', verifyToken, async (req, res) => {
  try {
    const version = await ClientVersion.findByPk(req.params.id);

    if (!version) {
      return res.status(404).json({ error: 'Version not found' });
    }

    // Unset all previous latest
    await ClientVersion.update(
      { isLatest: false },
      { where: { isLatest: true } }
    );

    // Set new latest
    version.isLatest = true;
    await version.save();

    // Fetch with uploader info
    const versionWithUploader = await ClientVersion.findByPk(version.id, {
      include: [{
        model: User,
        as: 'uploader',
        attributes: ['id', 'username', 'name']
      }]
    });

    res.json(versionWithUploader);
  } catch (error) {
    console.error('Error setting latest version:', error);
    res.status(500).json({ error: 'Failed to set latest version' });
  }
});

module.exports = router;