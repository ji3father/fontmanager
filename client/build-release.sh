#!/bin/bash
# Font Manager Client Build Script (Linux/macOS)
# This script builds the client application and creates a release package

set -e

VERSION=""
CONFIGURATION="Release"
OUTPUT_DIR="./releases"

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -v|--version)
            VERSION="$2"
            shift 2
            ;;
        -c|--configuration)
            CONFIGURATION="$2"
            shift 2
            ;;
        -o|--output)
            OUTPUT_DIR="$2"
            shift 2
            ;;
        *)
            echo "Unknown option: $1"
            echo "Usage: $0 -v|--version VERSION [-c|--configuration CONFIGURATION] [-o|--output OUTPUT_DIR]"
            exit 1
            ;;
    esac
done

# Validate version
if [ -z "$VERSION" ]; then
    echo "Error: Version is required"
    echo "Usage: $0 -v|--version VERSION [-c|--configuration CONFIGURATION] [-o|--output OUTPUT_DIR]"
    exit 1
fi

# Validate version format (semantic versioning)
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "Error: Invalid version format. Please use semantic versioning (e.g., 1.0.0)"
    exit 1
fi

echo "=================================="
echo "Font Manager Client Build Script"
echo "=================================="
echo "Version: $VERSION"
echo "Configuration: $CONFIGURATION"
echo ""

# Paths
PROJECT_DIR="./FontManagerClient/FontManagerClient"
PROJECT_FILE="$PROJECT_DIR/FontManagerClient.csproj"
PUBLISH_DIR="$PROJECT_DIR/bin/$CONFIGURATION/net8.0-windows/publish"
RELEASE_DIR="$OUTPUT_DIR/v$VERSION"

# Check if project file exists
if [ ! -f "$PROJECT_FILE" ]; then
    echo "Error: Project file not found: $PROJECT_FILE"
    exit 1
fi

# Create output directory
mkdir -p "$OUTPUT_DIR"

if [ -d "$RELEASE_DIR" ]; then
    echo "Removing existing release directory..."
    rm -rf "$RELEASE_DIR"
fi

mkdir -p "$RELEASE_DIR"

# Update version in project file
echo "Updating version in project file..."
sed -i.bak "s|<Version>.*</Version>|<Version>$VERSION</Version>|g" "$PROJECT_FILE"
sed -i.bak "s|<AssemblyVersion>.*</AssemblyVersion>|<AssemblyVersion>$VERSION</AssemblyVersion>|g" "$PROJECT_FILE"
sed -i.bak "s|<FileVersion>.*</FileVersion>|<FileVersion>$VERSION</FileVersion>|g" "$PROJECT_FILE"
rm -f "$PROJECT_FILE.bak"

echo "Version updated to $VERSION"
echo ""

# Clean previous builds
echo "Cleaning previous builds..."
dotnet clean "$PROJECT_FILE" --configuration "$CONFIGURATION" > /dev/null

# Build the project
echo "Building project..."
dotnet build "$PROJECT_FILE" --configuration "$CONFIGURATION"

echo "Build successful!"
echo ""

# Publish the project (self-contained for Windows)
echo "Publishing application..."
dotnet publish "$PROJECT_FILE" \
    --configuration "$CONFIGURATION" \
    --output "$PUBLISH_DIR" \
    --runtime win-x64 \
    --self-contained false \
    -p:PublishSingleFile=false \
    -p:PublishReadyToRun=false

echo "Publish successful!"
echo ""

# Create release package (ZIP)
echo "Creating release package..."
ZIP_FILE_NAME="FontManagerClient-$VERSION-win-x64.zip"
ZIP_FILE_PATH="$RELEASE_DIR/$ZIP_FILE_NAME"

# Copy published files to release directory
TEMP_DIR="$RELEASE_DIR/FontManagerClient"
cp -r "$PUBLISH_DIR" "$TEMP_DIR"

# Create ZIP archive
(cd "$RELEASE_DIR" && zip -r "$ZIP_FILE_NAME" "FontManagerClient" > /dev/null)

# Clean up temp directory
rm -rf "$TEMP_DIR"

echo "Release package created: $ZIP_FILE_PATH"
echo ""

# Create release notes template
RELEASE_NOTES_FILE="$RELEASE_DIR/release-notes.txt"
cat > "$RELEASE_NOTES_FILE" <<EOF
Font Manager Client v$VERSION
==============================

Release Date: $(date +%Y-%m-%d)

Changes:
--------
- [Add your changes here]

Installation:
-------------
1. Extract the ZIP file
2. Run FontManagerClient.exe
3. Login with your credentials

Requirements:
-------------
- Windows 10 or later
- .NET 8.0 Runtime (automatically installed if missing)

EOF

echo "Release notes template created: $RELEASE_NOTES_FILE"
echo ""

# Display summary
echo "=================================="
echo "Build Summary"
echo "=================================="
echo "Version: $VERSION"
echo "Configuration: $CONFIGURATION"
echo "Output Directory: $RELEASE_DIR"
echo "Release Package: $ZIP_FILE_NAME"
echo ""

# Get file size
ZIP_SIZE=$(du -h "$ZIP_FILE_PATH" | cut -f1)
echo "Package Size: $ZIP_SIZE"
echo ""

echo "Build completed successfully!"
echo ""
echo "Next steps:"
echo "1. Edit $RELEASE_NOTES_FILE with release notes"
echo "2. Upload $ZIP_FILE_NAME to the server using:"
echo "   curl -X POST http://server:3000/api/versions \\"
echo "        -H 'Authorization: Bearer YOUR_TOKEN' \\"
echo "        -F 'client=@$ZIP_FILE_PATH' \\"
echo "        -F 'version=$VERSION' \\"
echo "        -F 'releaseNotes=YOUR_RELEASE_NOTES'"
echo ""