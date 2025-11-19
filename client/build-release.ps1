# Font Manager Client Build Script
# This script builds the client application and creates a release package

param(
    [Parameter(Mandatory=$true)]
    [string]$Version,

    [Parameter(Mandatory=$false)]
    [string]$Configuration = "Release",

    [Parameter(Mandatory=$false)]
    [string]$OutputDir = ".\releases"
)

# Validate version format (semantic versioning)
if (-not ($Version -match '^\d+\.\d+\.\d+$')) {
    Write-Error "Invalid version format. Please use semantic versioning (e.g., 1.0.0)"
    exit 1
}

Write-Host "==================================" -ForegroundColor Cyan
Write-Host "Font Manager Client Build Script" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
Write-Host "Version: $Version" -ForegroundColor Yellow
Write-Host "Configuration: $Configuration" -ForegroundColor Yellow
Write-Host ""

# Paths
$ProjectDir = ".\FontManagerClient\FontManagerClient"
$ProjectFile = "$ProjectDir\FontManagerClient.csproj"
$PublishDir = "$ProjectDir\bin\$Configuration\net8.0-windows\publish"
$ReleaseDir = "$OutputDir\v$Version"

# Check if project file exists
if (-not (Test-Path $ProjectFile)) {
    Write-Error "Project file not found: $ProjectFile"
    exit 1
}

# Create output directory
if (-not (Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Path $OutputDir | Out-Null
}

if (Test-Path $ReleaseDir) {
    Write-Host "Removing existing release directory..." -ForegroundColor Yellow
    Remove-Item -Recurse -Force $ReleaseDir
}

New-Item -ItemType Directory -Path $ReleaseDir | Out-Null

# Update version in project file
Write-Host "Updating version in project file..." -ForegroundColor Green
$csprojContent = Get-Content $ProjectFile -Raw
$csprojContent = $csprojContent -replace '<Version>.*?</Version>', "<Version>$Version</Version>"
$csprojContent = $csprojContent -replace '<AssemblyVersion>.*?</AssemblyVersion>', "<AssemblyVersion>$Version</AssemblyVersion>"
$csprojContent = $csprojContent -replace '<FileVersion>.*?</FileVersion>', "<FileVersion>$Version</FileVersion>"
Set-Content -Path $ProjectFile -Value $csprojContent

Write-Host "Version updated to $Version" -ForegroundColor Green
Write-Host ""

# Clean previous builds
Write-Host "Cleaning previous builds..." -ForegroundColor Yellow
dotnet clean $ProjectFile --configuration $Configuration | Out-Null

# Build the project
Write-Host "Building project..." -ForegroundColor Green
dotnet build $ProjectFile --configuration $Configuration
if ($LASTEXITCODE -ne 0) {
    Write-Error "Build failed"
    exit 1
}

Write-Host "Build successful!" -ForegroundColor Green
Write-Host ""

# Publish the project (self-contained for Windows)
Write-Host "Publishing application..." -ForegroundColor Green
dotnet publish $ProjectFile `
    --configuration $Configuration `
    --output $PublishDir `
    --runtime win-x64 `
    --self-contained false `
    -p:PublishSingleFile=false `
    -p:PublishReadyToRun=false

if ($LASTEXITCODE -ne 0) {
    Write-Error "Publish failed"
    exit 1
}

Write-Host "Publish successful!" -ForegroundColor Green
Write-Host ""

# Create release package (ZIP)
Write-Host "Creating release package..." -ForegroundColor Green
$ZipFileName = "FontManagerClient-$Version-win-x64.zip"
$ZipFilePath = "$ReleaseDir\$ZipFileName"

# Copy published files to release directory
$TempDir = "$ReleaseDir\FontManagerClient"
Copy-Item -Path $PublishDir -Destination $TempDir -Recurse

# Create ZIP archive
Compress-Archive -Path $TempDir -DestinationPath $ZipFilePath -Force

# Clean up temp directory
Remove-Item -Recurse -Force $TempDir

Write-Host "Release package created: $ZipFilePath" -ForegroundColor Green
Write-Host ""

# Create release notes template
$ReleaseNotesFile = "$ReleaseDir\release-notes.txt"
@"
Font Manager Client v$Version
==============================

Release Date: $(Get-Date -Format "yyyy-MM-dd")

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

"@ | Out-File -FilePath $ReleaseNotesFile -Encoding UTF8

Write-Host "Release notes template created: $ReleaseNotesFile" -ForegroundColor Green
Write-Host ""

# Display summary
Write-Host "==================================" -ForegroundColor Cyan
Write-Host "Build Summary" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
Write-Host "Version: $Version" -ForegroundColor Yellow
Write-Host "Configuration: $Configuration" -ForegroundColor Yellow
Write-Host "Output Directory: $ReleaseDir" -ForegroundColor Yellow
Write-Host "Release Package: $ZipFileName" -ForegroundColor Yellow
Write-Host ""

# Get file size
$ZipSize = (Get-Item $ZipFilePath).Length / 1MB
Write-Host "Package Size: $([math]::Round($ZipSize, 2)) MB" -ForegroundColor Yellow
Write-Host ""

Write-Host "Build completed successfully!" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Edit $ReleaseNotesFile with release notes" -ForegroundColor White
Write-Host "2. Upload $ZipFileName to the server using:" -ForegroundColor White
Write-Host "   curl -X POST http://server:3000/api/versions \" -ForegroundColor Gray
Write-Host "        -H 'Authorization: Bearer YOUR_TOKEN' \" -ForegroundColor Gray
Write-Host "        -F 'client=@$ZipFilePath' \" -ForegroundColor Gray
Write-Host "        -F 'version=$Version' \" -ForegroundColor Gray
Write-Host "        -F 'releaseNotes=YOUR_RELEASE_NOTES'" -ForegroundColor Gray
Write-Host ""