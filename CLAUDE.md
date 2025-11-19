# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Font Manager is a client-server system for centrally managing and distributing font files to Windows clients. The server provides a web-based management interface and REST API, while the C# WPF client automatically syncs and installs fonts to user machines.

## Development Commands

### Server

```bash
cd server

# Install dependencies
npm install

# Development mode (auto-restart on changes)
npm run dev

# Production mode
npm start

# Database setup
createdb fontmanager
cp .env.example .env  # Configure database credentials
```

**Environment Variables:**
- `PORT`: Server port (default: 3000)
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`: PostgreSQL
- `JWT_SECRET`: JWT signing secret
- `JWT_EXPIRE`: Token expiration (default: "7d")
- `FONTS_DIR`: Font storage directory (default: "./fonts")

**Default Admin Account**:
- Username: `fontadmin`
- Password: `vhsxmaoslwj`

### Client

```bash
cd client/FontManagerClient

# Build and run
dotnet restore
dotnet build
dotnet run

# Or open FontManagerClient.sln in Visual Studio/Rider
```

## Architecture

### Server (Node.js + Express)

**Technology Stack:**
- Backend: Express.js 5 with Sequelize ORM
- Database: PostgreSQL
- Authentication: JWT-based with bcrypt password hashing
- File Monitoring: chokidar + node-cron (10-minute intervals)
- Frontend: Vanilla JavaScript with server-side rendered HTML
- Font Parsing: opentype.js (TTF/OTF) and fontkit (TTC files)
- ZIP Processing: adm-zip for bulk font uploads

**Key Architecture Patterns:**

1. **Authentication System**: JWT-based authentication via `/auth/login` and `/auth/register` endpoints. Use the `verifyToken` middleware from `src/middleware/auth.js` for protected routes. Google OAuth remnants exist but are not actively used.

2. **Database Models** (Sequelize):
   - `User`: username, password (hashed), email, name, googleId (legacy), lastLogin
   - `Font`: name, fileName, filePath, fileSize, fileCrc32, fontFormats (array), uploadedBy (FK to User), uploadedAt
   - Relationship: `Font.belongsTo(User)` via `uploadedBy`

3. **Font File Management**:
   - Physical files stored in `FONTS_DIR` (default: `./fonts`)
   - `FontWatcher` service synchronizes file system with database every 10 minutes
   - Two-stage upload process: preview (temp) → confirm (permanent)
   - CRC32 checksums for duplicate detection
   - Automatic font name extraction using opentype.js for TTF/OTF, fontkit for TTC
   - Supported formats: `.ttf`, `.otf`, `.ttc` only

4. **File Upload Features**:
   - Single font upload: Max 50MB per file
   - ZIP bulk upload: Max 500MB, recursive extraction
   - Temp directory management with hourly cleanup
   - Preview endpoint returns metadata before confirmation

5. **Pagination and Filtering**:
   - Server-side pagination (15 items per page by default)
   - Server-side search by font name (case-insensitive)
   - Server-side filtering by format
   - Server-side sorting with configurable field and order
   - Reverse numbering in UI (newest items have highest numbers)

### Client (C# WPF - .NET 8)

**Key Components:**

1. **FontInstaller** (`Services/FontInstaller.cs`):
   - Installs to user folder: `%LOCALAPPDATA%\Microsoft\Windows\Fonts`
   - Registry: `HKCU\Software\Microsoft\Windows NT\CurrentVersion\Fonts`
   - Win32 API: `AddFontResourceEx` with flag `0`
   - No admin privileges required

2. **Sync Features**:
   - Background thread processing for all font operations
   - Progress tracking with UI updates
   - Automatic font list refresh after login
   - Individual and bulk font installation

## API Endpoints

### Authentication
- `POST /auth/login` - Login (returns JWT)
- `POST /auth/register` - Create account
- `GET /auth/me` - Current user info (requires JWT)

### Font Management (requires JWT)
- `GET /api/fonts` - List fonts with pagination/filtering
  - Query params: `page`, `limit`, `search`, `format`, `sortField`, `sortOrder`
- `POST /api/fonts/preview` - Upload font to temp (multipart/form-data)
- `POST /api/fonts/confirm` - Confirm upload from temp
- `DELETE /api/fonts/preview/:fileName` - Cancel temp upload
- `POST /api/fonts/upload-zip` - Bulk upload via ZIP
- `GET /api/fonts/:id` - Font details (includes ttcFontNames for TTC files)
- `GET /api/fonts/:id/download` - Download font
- `DELETE /api/fonts/:id` - Delete font

### User Management (requires JWT)
- `GET /api/users` - List users
- `POST /api/users` - Create user
- `PUT /api/users/:id` - Update user
- `DELETE /api/users/:id` - Delete user

## Recent Major Features

### TTC File Support
- Uses fontkit library for parsing TTC (TrueType Collection) files
- Extracts all font names from collection
- UI shows tabs for previewing different fonts in collection
- First font name used as main display name

### Advanced UI Features
- Clickable table headers for sorting
- Separate file size column with human-readable formatting
- Total file size display with count
- Real-time search and format filtering
- Filter state persistence during pagination

### ZIP Bulk Upload
- Endpoint: `/api/fonts/upload-zip`
- Recursive directory traversal in ZIP
- Batch processing with individual error handling
- Returns detailed upload report (success/duplicate/failed)

## Key Files to Understand

**Server Core:**
- `src/app.js` - Express app setup, FontWatcher initialization
- `src/routes/fonts.js` - All font endpoints including ZIP upload, pagination, filtering
- `src/services/fontWatcher.js` - File system monitoring, CRC32 validation
- `src/utils/fontParser.js` - OpenType.js and fontkit integration for name extraction
- `src/utils/crc32.js` - Checksum calculation for duplicates

**Frontend:**
- `public/index.html` - Main UI with filter controls and sortable table
- `public/js/app.js` - Client-side logic with server-side filtering/sorting
- `public/css/styles.css` - Compact table styling

**Client (WPF):**
- `MainWindow.xaml.cs` - Background sync implementation
- `Services/FontInstaller.cs` - Win32 font installation
- `Models/FontInfo.cs` - Font data structures

## Important Implementation Details

### Server

1. **Two-Stage Upload**: Files upload to temp directory first, then move to permanent storage on confirmation. Prevents incomplete uploads.

2. **CRC32 Deduplication**: Every font has a CRC32 checksum to prevent exact duplicates even with different filenames.

3. **Temp Cleanup**: Hourly job deletes temp files older than 1 hour.

4. **TTC Font Handling**:
   - `extractTTCFontNames()` returns array of all font names in collection
   - Main font name is first in array
   - Preview UI dynamically creates tabs for each font

5. **Server-Side Operations**: Search, filtering, sorting, and pagination all happen server-side for performance with large datasets.

### Client

1. **Background Processing**: All font operations run on background threads to prevent UI freezing.

2. **Registry Format**: Must be exactly `"Font Name (TrueType)"` or `"Font Name (OpenType)"` with only filename as value.

3. **Progress Tracking**: Uses IProgress<string> for thread-safe UI updates during sync operations.

## Troubleshooting

### Server

**TTC Files Not Registering**:
- Ensure `.ttc` is in allowed extensions in `fontWatcher.js`
- Check fontkit is installed (`npm list fontkit`)
- Verify file permissions in fonts directory

**ZIP Upload Issues**:
- Check file size < 500MB
- Verify ZIP contains valid font files (.ttf, .otf, .ttc only)
- Check temp directory permissions
- Monitor server logs for extraction errors

**Pagination/Filter Issues**:
- Check Sequelize query construction in `routes/fonts.js`
- Verify Op.iLike for PostgreSQL compatibility
- Ensure proper URL encoding of search parameters

### Client

**Sync Hangs**:
- Check network connectivity to server
- Verify JWT token hasn't expired
- Look for background thread exceptions in debug output

**Fonts Not Visible**:
- Confirm installation path: `%LOCALAPPDATA%\Microsoft\Windows\Fonts`
- Check registry entries in `HKCU`
- Restart target applications (Word, Excel, etc.)
- Verify `AddFontResourceEx` flag is `0` not `0x10`