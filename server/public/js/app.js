// Global state
let currentUser = null;
let authToken = null;
let allFonts = []; // Store all fonts for filtering and sorting
let displayedFonts = []; // Store filtered/sorted fonts
let currentSortField = 'uploadedAt'; // Default sort field
let currentSortOrder = 'DESC'; // Default sort order
let currentPage = 1;
let totalPages = 1;
let totalItems = 0;
let itemsPerPage = 15;
let totalFileSize = 0;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    checkAuth();
});

// Format file size for display
function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Check authentication
function checkAuth() {
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');

    if (token) {
        authToken = token;
        localStorage.setItem('authToken', token);
        window.history.replaceState({}, document.title, '/');
        showDashboard();
        loadUserInfo();
        loadFonts(currentPage);
    } else {
        authToken = localStorage.getItem('authToken');
        if (authToken) {
            showDashboard();
            loadUserInfo();
            loadFonts(currentPage);
        } else {
            showLogin();
        }
    }
}

// Show/Hide pages
function showLogin() {
    document.getElementById('loginPage').style.display = 'block';
    document.getElementById('registerPage').style.display = 'none';
    document.getElementById('dashboardPage').style.display = 'none';
}

function showRegisterForm() {
    document.getElementById('loginPage').style.display = 'none';
    document.getElementById('registerPage').style.display = 'block';
    document.getElementById('dashboardPage').style.display = 'none';
}

function showLoginForm() {
    showLogin();
}

function showDashboard() {
    document.getElementById('loginPage').style.display = 'none';
    document.getElementById('registerPage').style.display = 'none';
    document.getElementById('dashboardPage').style.display = 'block';
}

// Login
async function login(event) {
    event.preventDefault();

    const username = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;

    try {
        const response = await fetch('/auth/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (!response.ok) {
            alert(data.error || '로그인에 실패했습니다.');
            return;
        }

        authToken = data.token;
        localStorage.setItem('authToken', authToken);
        currentUser = data.user;

        showDashboard();
        loadUserInfo();
        loadFonts(currentPage);
    } catch (error) {
        console.error('Login error:', error);
        alert('로그인 중 오류가 발생했습니다.');
    }
}

// Register
async function register(event) {
    event.preventDefault();

    const username = document.getElementById('registerUsername').value;
    const password = document.getElementById('registerPassword').value;
    const email = document.getElementById('registerEmail').value;
    const name = document.getElementById('registerName').value;

    try {
        const response = await fetch('/auth/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password, email, name })
        });

        const data = await response.json();

        if (!response.ok) {
            alert(data.error || '회원가입에 실패했습니다.');
            return;
        }

        alert('회원가입이 완료되었습니다. 로그인해주세요.');
        showLogin();
        document.getElementById('loginUsername').value = username;
    } catch (error) {
        console.error('Register error:', error);
        alert('회원가입 중 오류가 발생했습니다.');
    }
}

// Logout
async function logout() {
    try {
        await fetch('/auth/logout', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });
    } catch (error) {
        console.error('Logout error:', error);
    }

    localStorage.removeItem('authToken');
    authToken = null;
    currentUser = null;
    showLogin();
}

// Load user info
async function loadUserInfo() {
    try {
        const response = await fetch('/auth/me', {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (response.ok) {
            const data = await response.json();
            currentUser = data.user;
            document.getElementById('userName').textContent = currentUser.name;
        }
    } catch (error) {
        console.error('Failed to load user info:', error);
    }
}

// Load fonts with pagination
async function loadFonts(page = 1) {
    const tbody = document.getElementById('fontsTableBody');
    tbody.innerHTML = '<tr><td colspan="7" class="text-center">로딩 중...</td></tr>';

    try {
        // Get current search and filter values
        const searchInput = document.getElementById('searchInput');
        const formatFilter = document.getElementById('formatFilter');
        const searchTerm = searchInput ? searchInput.value : '';
        const format = formatFilter ? formatFilter.value : '';

        // Build query params
        const params = new URLSearchParams({
            page: page,
            limit: itemsPerPage,
            sortField: currentSortField,
            sortOrder: currentSortOrder
        });

        if (searchTerm) params.append('search', searchTerm);
        if (format) params.append('format', format);

        const response = await fetch(`/api/fonts?${params.toString()}`, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (!response.ok) {
            throw new Error('Failed to load fonts');
        }

        const data = await response.json();
        allFonts = data.fonts;

        // Update pagination info
        if (data.pagination) {
            currentPage = data.pagination.currentPage;
            totalPages = data.pagination.totalPages;
            totalItems = data.pagination.totalItems;
            itemsPerPage = data.pagination.itemsPerPage;
        }

        // Update total file size
        if (data.totalFileSize !== undefined) {
            totalFileSize = data.totalFileSize;
        }

        // Display fonts
        displayFonts(allFonts);
        updatePaginationControls();
    } catch (error) {
        console.error('Error loading fonts:', error);
        tbody.innerHTML = '<tr><td colspan="7" class="text-center">폰트 목록을 불러오는데 실패했습니다.</td></tr>';
    }
}

// Display fonts in table
function displayFonts(fonts) {
    const tbody = document.getElementById('fontsTableBody');
    const resultsCountEl = document.getElementById('resultsCount');

    if (fonts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center">폰트가 없습니다.</td></tr>';
        if (resultsCountEl) {
            resultsCountEl.textContent = '결과: 0개';
        }
        return;
    }

    // Update results count with total file size
    if (resultsCountEl) {
        resultsCountEl.textContent = `전체: ${totalItems}개 (${formatFileSize(totalFileSize)})`;
    }

    // Calculate reverse numbering
    const startNumber = totalItems - ((currentPage - 1) * itemsPerPage);

    tbody.innerHTML = fonts.map((font, index) => {
        const reverseNumber = startNumber - index;
        return `
        <tr>
            <td>${reverseNumber}</td>
            <td>${escapeHtml(font.name)}</td>
            <td>
                ${font.fontFormats.map(format =>
                    `<span class="badge">${format.toUpperCase()}</span>`
                ).join(' ')}
            </td>
            <td>${formatFileSize(font.fileSize || 0)}</td>
            <td>${new Date(font.uploadedAt).toLocaleDateString('ko-KR')}</td>
            <td>${font.uploader ? escapeHtml(font.uploader.name) : '시스템'}</td>
            <td>
                <div class="action-buttons">
                    <button onclick="previewFont(${font.id}, '${escapeHtml(font.name)}')"
                            class="btn btn-info btn-small">미리보기</button>
                    <button onclick="deleteFont(${font.id})"
                            class="btn btn-danger btn-small">삭제</button>
                </div>
            </td>
        </tr>
    `}).join('');
}

// Handle search input change
function handleSearchChange() {
    // Reset to page 1 when search changes
    currentPage = 1;
    loadFonts(1);
}

// Handle filter change
function handleFilterChange() {
    // Reset to page 1 when filter changes
    currentPage = 1;
    loadFonts(1);
}

// Handle header click for sorting
function handleSort(field) {
    // If clicking the same field, toggle order
    if (currentSortField === field) {
        currentSortOrder = currentSortOrder === 'asc' ? 'desc' : 'asc';
    } else {
        // New field, default to ascending except for uploadedAt which defaults to descending
        currentSortField = field;
        currentSortOrder = field === 'uploadedAt' ? 'desc' : 'asc';
    }

    // Update sort order to match SQL
    if (currentSortOrder === 'asc') {
        currentSortOrder = 'ASC';
    } else {
        currentSortOrder = 'DESC';
    }

    // Reload with new sort
    loadFonts(currentPage);
    updateSortIndicators();
}

// Update sort indicators
function updateSortIndicators() {
    // Clear all indicators
    const indicators = document.querySelectorAll('.sort-indicator');
    indicators.forEach(indicator => {
        indicator.className = 'sort-indicator';
    });

    // Set active indicator
    const activeIndicator = document.getElementById(`sort-${currentSortField}`);
    if (activeIndicator) {
        const orderClass = currentSortOrder.toLowerCase();
        activeIndicator.className = `sort-indicator ${orderClass}`;
    }
}

// Apply sorting
function applySorting() {
    const sortedFonts = [...displayedFonts].sort((a, b) => {
        let aVal, bVal;

        switch (currentSortField) {
            case 'name':
                aVal = a.name.toLowerCase();
                bVal = b.name.toLowerCase();
                break;
            case 'uploadedAt':
                aVal = new Date(a.uploadedAt).getTime();
                bVal = new Date(b.uploadedAt).getTime();
                break;
            case 'format':
                aVal = a.fontFormats[0] || '';
                bVal = b.fontFormats[0] || '';
                break;
            case 'uploader':
                aVal = a.uploader ? a.uploader.name.toLowerCase() : 'zzz'; // System fonts go last
                bVal = b.uploader ? b.uploader.name.toLowerCase() : 'zzz';
                break;
            case 'fileSize':
                aVal = a.fileSize || 0;
                bVal = b.fileSize || 0;
                break;
            default:
                return 0;
        }

        if (currentSortOrder === 'asc') {
            return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
        } else {
            return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
        }
    });

    displayFonts(sortedFonts);
    updateSortIndicators();
}

// Upload Modal state
let fontPreviewData = null;
let currentUploadType = 'single';

function showUploadModal() {
    document.getElementById('uploadModal').classList.add('active');
    resetUploadForm();
    selectUploadType('single'); // Default to single upload
}

function closeUploadModal() {
    // Clean up temp file if exists
    if (fontPreviewData && fontPreviewData.fileName) {
        cleanupTempFont(fontPreviewData.fileName);
    }

    document.getElementById('uploadModal').classList.remove('active');
    resetUploadForm();
    resetZipUploadForm();
}

function resetUploadForm() {
    document.getElementById('uploadForm').reset();
    const fontNameInput = document.getElementById('fontName');
    fontNameInput.value = '';
    fontNameInput.readOnly = true;
    document.getElementById('uploadButton').disabled = true;
    document.getElementById('duplicateWarning').style.display = 'none';
    fontPreviewData = null;
}

function resetZipUploadForm() {
    document.getElementById('zipUploadForm').reset();
    document.getElementById('zipUploadButton').disabled = true;
    document.getElementById('zipUploadStatus').style.display = 'none';
    document.getElementById('zipUploadResults').style.display = 'none';
}

// Select upload type
function selectUploadType(type) {
    currentUploadType = type;

    if (type === 'single') {
        document.getElementById('singleUploadBtn').className = 'btn btn-primary';
        document.getElementById('zipUploadBtn').className = 'btn btn-secondary';
        document.getElementById('uploadForm').style.display = 'block';
        document.getElementById('zipUploadForm').style.display = 'none';
        document.getElementById('zipUploadResults').style.display = 'none';
    } else if (type === 'zip') {
        document.getElementById('singleUploadBtn').className = 'btn btn-secondary';
        document.getElementById('zipUploadBtn').className = 'btn btn-primary';
        document.getElementById('uploadForm').style.display = 'none';
        document.getElementById('zipUploadForm').style.display = 'block';
    }
}

// Handle font file change - upload to server for preview
async function handleFontFileChange(event) {
    const file = event.target.files[0];
    const fontNameInput = document.getElementById('fontName');
    const uploadButton = document.getElementById('uploadButton');
    const duplicateWarning = document.getElementById('duplicateWarning');

    if (!file) {
        resetUploadForm();
        return;
    }

    // Show loading state
    fontNameInput.value = '폰트 분석 중...';
    fontNameInput.readOnly = true;
    uploadButton.disabled = true;
    duplicateWarning.style.display = 'none';

    try {
        // Upload font file for preview
        const formData = new FormData();
        formData.append('font', file);

        const response = await fetch('/api/fonts/preview', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            },
            body: formData
        });

        if (!response.ok) {
            throw new Error('Failed to preview font');
        }

        fontPreviewData = await response.json();

        // Update UI with extracted font name
        fontNameInput.value = fontPreviewData.fontName;
        fontNameInput.readOnly = true;

        // Check if duplicate
        if (fontPreviewData.isDuplicate) {
            duplicateWarning.textContent = `경고: 이 폰트는 이미 "${fontPreviewData.existingFont.name}" (${fontPreviewData.existingFont.fileName})로 등록되어 있습니다.`;
            duplicateWarning.style.display = 'block';
            uploadButton.disabled = true;
        } else {
            uploadButton.disabled = false;
        }

    } catch (error) {
        console.error('Error previewing font:', error);
        fontNameInput.value = '폰트 분석 실패';
        alert('폰트 파일 분석에 실패했습니다.');

        // Clean up on error
        fontNameInput.readOnly = false;
        uploadButton.disabled = true;
    }
}

// Clean up temporary font file
async function cleanupTempFont(fileName) {
    try {
        await fetch(`/api/fonts/preview/${fileName}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });
    } catch (error) {
        console.error('Error cleaning up temp file:', error);
    }
}

// Upload Font - Confirm the previewed font
async function uploadFont(event) {
    event.preventDefault();

    if (!fontPreviewData) {
        alert('먼저 폰트 파일을 선택해주세요.');
        return;
    }

    if (fontPreviewData.isDuplicate) {
        alert('이미 등록된 폰트입니다.');
        return;
    }

    try {
        const response = await fetch('/api/fonts/confirm', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                tempPath: fontPreviewData.tempPath,
                fontName: fontPreviewData.fontName,
                fileCrc32: fontPreviewData.fileCrc32
            })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Upload failed');
        }

        alert('폰트가 성공적으로 업로드되었습니다.');
        fontPreviewData = null; // Clear preview data so cleanup doesn't delete the confirmed font
        closeUploadModal();
        loadFonts(currentPage);
    } catch (error) {
        console.error('Error uploading font:', error);
        alert('폰트 업로드에 실패했습니다: ' + error.message);
    }
}

// Global variables for TTC font preview
let currentFontBlob = null;
let currentFontId = null;
let ttcFontNames = null;
let currentTTCIndex = 0;

// Preview Font
async function previewFont(fontId, fontName) {
    const modal = document.getElementById('previewModal');
    const loadingDiv = document.getElementById('previewLoading');
    const errorDiv = document.getElementById('previewError');
    const contentDiv = document.getElementById('previewContent');
    const ttcTabsDiv = document.getElementById('ttcFontTabs');

    // Show modal and loading state
    modal.classList.add('active');
    loadingDiv.style.display = 'block';
    errorDiv.style.display = 'none';
    contentDiv.style.display = 'none';
    ttcTabsDiv.style.display = 'none';

    try {
        // Fetch font information
        const response = await fetch(`/api/fonts/${fontId}`, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (!response.ok) {
            throw new Error('Failed to load font information');
        }

        const data = await response.json();
        const font = data.font;

        // Store font info globally
        currentFontId = fontId;
        ttcFontNames = font.ttcFontNames || null;

        // Load font file
        const fontUrl = `/api/fonts/${fontId}/download`;
        const fontResponse = await fetch(fontUrl, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (!fontResponse.ok) {
            throw new Error('Failed to download font file');
        }

        // Store blob globally for TTC fonts
        currentFontBlob = await fontResponse.blob();

        // Handle TTC fonts with tabs
        if (ttcFontNames && ttcFontNames.length > 1) {
            // Show tabs for TTC
            ttcTabsDiv.style.display = 'block';
            const tabsContainer = document.getElementById('fontTabsContainer');
            tabsContainer.innerHTML = '';

            // Create tabs for each font in TTC
            ttcFontNames.forEach((name, index) => {
                const tab = document.createElement('div');
                tab.className = 'font-tab' + (index === 0 ? ' active' : '');
                tab.textContent = name;
                tab.onclick = () => selectTTCFont(index);
                tabsContainer.appendChild(tab);
            });

            // Load first font
            await loadFontAtIndex(0, ttcFontNames[0]);
        } else {
            // Load single font (TTF/OTF or single-font TTC)
            await loadSingleFont(currentFontBlob, fontName);
        }

        // Update modal title
        document.getElementById('previewFontName').textContent = `${fontName} 미리보기`;

        // Reset font size
        document.getElementById('previewFontSize').value = 20;
        document.getElementById('fontSizeDisplay').textContent = '20px';
        updatePreviewFontSize(20);

        // Show content
        loadingDiv.style.display = 'none';
        contentDiv.style.display = 'block';

    } catch (error) {
        console.error('Error loading font preview:', error);

        // Show error
        loadingDiv.style.display = 'none';
        errorDiv.style.display = 'block';
        contentDiv.style.display = 'none';

        // Close modal after 2 seconds without alert
        setTimeout(() => {
            closePreviewModal();
        }, 2000);
    }
}

// Select TTC font by index
async function selectTTCFont(index) {
    // Update active tab
    const tabs = document.querySelectorAll('.font-tab');
    tabs.forEach((tab, i) => {
        tab.classList.toggle('active', i === index);
    });

    currentTTCIndex = index;
    await loadFontAtIndex(index, ttcFontNames[index]);
}

// Load font at specific index for TTC
async function loadFontAtIndex(index, fontName) {
    try {
        // Clear existing fonts
        for (const f of document.fonts) {
            if (f.family.startsWith(`PreviewFont_`)) {
                document.fonts.delete(f);
            }
        }

        // For TTC files, request the extracted font from the server
        const fontUrl = `/api/fonts/${currentFontId}/ttc/${index}`;
        const fontResponse = await fetch(fontUrl, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (!fontResponse.ok) {
            throw new Error('Failed to load font from TTC');
        }

        const fontBlob = await fontResponse.blob();
        const fontObjectUrl = URL.createObjectURL(fontBlob);
        const fontFamily = `PreviewFont_${currentFontId}_${index}`;

        const fontFace = new FontFace(fontFamily, `url("${fontObjectUrl}")`);
        await fontFace.load();
        document.fonts.add(fontFace);

        // Apply font to preview elements
        applyFontToPreview(fontFamily);

        // Update title with selected font name
        const mainTitle = document.getElementById('previewFontName').textContent.split(' - ')[0];
        if (ttcFontNames && ttcFontNames.length > 1) {
            document.getElementById('previewFontName').textContent = `${mainTitle} - ${fontName}`;
        }
    } catch (error) {
        console.error('Error loading font at index:', error);
    }
}

// Load single font (non-TTC or single font)
async function loadSingleFont(blob, fontName) {
    try {
        // Clear existing fonts
        for (const f of document.fonts) {
            if (f.family.startsWith(`PreviewFont_`)) {
                document.fonts.delete(f);
            }
        }

        const fontObjectUrl = URL.createObjectURL(blob);
        const fontFamily = `PreviewFont_${currentFontId}_0`;

        const fontFace = new FontFace(fontFamily, `url(${fontObjectUrl})`);

        await fontFace.load();
        document.fonts.add(fontFace);

        // Apply font to preview elements
        applyFontToPreview(fontFamily);
    } catch (error) {
        console.error('Error loading single font:', error);
    }
}

// Apply font to preview elements
function applyFontToPreview(fontFamily) {
    const previewElements = [
        'previewLowercase',
        'previewUppercase',
        'previewNumbers',
        'previewKorean'
    ];

    previewElements.forEach(elementId => {
        const element = document.getElementById(elementId);
        if (element) {
            element.style.fontFamily = `"${fontFamily}", sans-serif`;
        }
    });
}

// Update font size in preview
function updatePreviewFontSize(size) {
    const sizeDisplay = document.getElementById('fontSizeDisplay');
    sizeDisplay.textContent = `${size}px`;

    // Update all preview text elements
    const previewTexts = document.querySelectorAll('.preview-text');
    previewTexts.forEach(element => {
        element.style.fontSize = `${size}px`;
    });
}

function closePreviewModal() {
    const modal = document.getElementById('previewModal');
    modal.classList.remove('active');

    // Clean up loaded fonts
    for (const font of document.fonts) {
        if (font.family.startsWith('PreviewFont_')) {
            document.fonts.delete(font);
        }
    }

    // Reset preview elements
    const previewElements = [
        'previewLowercase',
        'previewUppercase',
        'previewNumbers',
        'previewKorean'
    ];

    previewElements.forEach(elementId => {
        const element = document.getElementById(elementId);
        if (element) {
            element.style.fontFamily = '';
        }
    });

    // Reset global variables
    currentFontBlob = null;
    currentFontId = null;
    ttcFontNames = null;
    currentTTCIndex = 0;

    // Hide TTC tabs
    const ttcTabsDiv = document.getElementById('ttcFontTabs');
    if (ttcTabsDiv) {
        ttcTabsDiv.style.display = 'none';
    }
}

// Pagination controls
function updatePaginationControls() {
    const paginationControls = document.getElementById('paginationControls');
    const prevBtn = document.getElementById('prevPageBtn');
    const nextBtn = document.getElementById('nextPageBtn');
    const pageInfo = document.getElementById('pageInfo');

    if (paginationControls) {
        // Show pagination if there are pages
        paginationControls.style.display = totalPages > 1 ? 'block' : 'none';

        // Update page info
        if (pageInfo) {
            pageInfo.textContent = `${currentPage} / ${totalPages}`;
        }

        // Update button states
        if (prevBtn) {
            prevBtn.disabled = currentPage <= 1;
        }
        if (nextBtn) {
            nextBtn.disabled = currentPage >= totalPages;
        }
    }
}

// Navigate to page
function goToPage(direction) {
    if (direction === 'prev' && currentPage > 1) {
        currentPage--;
    } else if (direction === 'next' && currentPage < totalPages) {
        currentPage++;
    } else if (typeof direction === 'number') {
        currentPage = direction;
    }

    loadFonts(currentPage);
}

// Delete Font
async function deleteFont(fontId) {
    if (!confirm('정말로 이 폰트를 삭제하시겠습니까?')) {
        return;
    }

    try {
        const response = await fetch(`/api/fonts/${fontId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });

        if (!response.ok) {
            throw new Error('Delete failed');
        }

        alert('폰트가 삭제되었습니다.');
        loadFonts(currentPage);
    } catch (error) {
        console.error('Error deleting font:', error);
        alert('폰트 삭제에 실패했습니다.');
    }
}

// Handle ZIP file change
function handleZipFileChange(event) {
    const file = event.target.files[0];
    const uploadButton = document.getElementById('zipUploadButton');
    const statusDiv = document.getElementById('zipUploadStatus');

    if (!file) {
        uploadButton.disabled = true;
        statusDiv.style.display = 'none';
        return;
    }

    if (!file.name.toLowerCase().endsWith('.zip')) {
        statusDiv.textContent = 'ZIP 파일만 업로드 가능합니다.';
        statusDiv.style.backgroundColor = '#ffebee';
        statusDiv.style.color = '#d32f2f';
        statusDiv.style.display = 'block';
        uploadButton.disabled = true;
        return;
    }

    statusDiv.textContent = `선택된 파일: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;
    statusDiv.style.backgroundColor = '#e8f5e9';
    statusDiv.style.color = '#2e7d32';
    statusDiv.style.display = 'block';
    uploadButton.disabled = false;
}

// Upload ZIP file
async function uploadZipFile(event) {
    event.preventDefault();

    const fileInput = document.getElementById('zipFile');
    const file = fileInput.files[0];
    const uploadButton = document.getElementById('zipUploadButton');
    const statusDiv = document.getElementById('zipUploadStatus');
    const resultsDiv = document.getElementById('zipUploadResults');

    if (!file) {
        alert('ZIP 파일을 선택해주세요.');
        return;
    }

    // Show loading state
    uploadButton.disabled = true;
    statusDiv.textContent = 'ZIP 파일 업로드 중... 잠시만 기다려주세요.';
    statusDiv.style.backgroundColor = '#e3f2fd';
    statusDiv.style.color = '#1976d2';
    statusDiv.style.display = 'block';
    resultsDiv.style.display = 'none';

    const formData = new FormData();
    formData.append('zipFile', file);

    try {
        const response = await fetch('/api/fonts/upload-zip', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            },
            body: formData
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'ZIP 업로드 실패');
        }

        // Show results
        displayZipUploadResults(data);

        // Reset form
        fileInput.value = '';
        uploadButton.disabled = true;
        statusDiv.style.display = 'none';

        // Reload fonts list
        loadFonts(currentPage);

    } catch (error) {
        console.error('Error uploading ZIP:', error);
        statusDiv.textContent = `업로드 실패: ${error.message}`;
        statusDiv.style.backgroundColor = '#ffebee';
        statusDiv.style.color = '#d32f2f';
        uploadButton.disabled = false;
    }
}

// Display ZIP upload results
function displayZipUploadResults(data) {
    const resultsDiv = document.getElementById('zipUploadResults');
    const summaryDiv = document.getElementById('zipResultsSummary');
    const detailDiv = document.getElementById('zipResultsDetail');

    // Update summary counts
    if (data.summary) {
        document.getElementById('zipSuccessCount').textContent = data.summary.uploaded || 0;
        document.getElementById('zipDuplicateCount').textContent = data.summary.duplicates || 0;
        document.getElementById('zipFailedCount').textContent = data.summary.failed || 0;
    }

    // Build detail HTML
    let detailHtml = '';

    // Success section
    if (data.uploadedFonts && data.uploadedFonts.length > 0) {
        detailHtml += '<div style="margin-bottom: 20px;">';
        detailHtml += '<h4 style="color: #4CAF50; margin-bottom: 10px;">✅ 업로드 성공</h4>';
        detailHtml += '<ul style="list-style: none; padding: 0;">';
        data.uploadedFonts.forEach(font => {
            detailHtml += `<li style="padding: 5px; background: #e8f5e9; margin: 2px 0; border-radius: 3px;">
                ${escapeHtml(font.fileName)} → ${escapeHtml(font.name)}
            </li>`;
        });
        detailHtml += '</ul></div>';
    }

    // Duplicate section
    if (data.duplicateFonts && data.duplicateFonts.length > 0) {
        detailHtml += '<div style="margin-bottom: 20px;">';
        detailHtml += '<h4 style="color: #FFC107; margin-bottom: 10px;">⚠️ 중복된 폰트</h4>';
        detailHtml += '<ul style="list-style: none; padding: 0;">';
        data.duplicateFonts.forEach(font => {
            detailHtml += `<li style="padding: 5px; background: #fff3e0; margin: 2px 0; border-radius: 3px;">
                ${escapeHtml(font.fileName)} - 이미 존재: ${escapeHtml(font.existingFont.name)}
            </li>`;
        });
        detailHtml += '</ul></div>';
    }

    // Failed section
    if (data.failedFonts && data.failedFonts.length > 0) {
        detailHtml += '<div style="margin-bottom: 20px;">';
        detailHtml += '<h4 style="color: #F44336; margin-bottom: 10px;">❌ 업로드 실패</h4>';
        detailHtml += '<ul style="list-style: none; padding: 0;">';
        data.failedFonts.forEach(font => {
            detailHtml += `<li style="padding: 5px; background: #ffebee; margin: 2px 0; border-radius: 3px;">
                ${escapeHtml(font.fileName)}: ${escapeHtml(font.error)}
            </li>`;
        });
        detailHtml += '</ul></div>';
    }

    detailDiv.innerHTML = detailHtml;
    resultsDiv.style.display = 'block';
}

// Utility functions
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}

// Close modal when clicking outside
window.onclick = function(event) {
    const uploadModal = document.getElementById('uploadModal');
    const previewModal = document.getElementById('previewModal');

    if (event.target === uploadModal) {
        closeUploadModal();
    }
    if (event.target === previewModal) {
        closePreviewModal();
    }
}