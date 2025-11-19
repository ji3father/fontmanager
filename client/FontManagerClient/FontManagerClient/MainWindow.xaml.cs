using FontManagerClient.Services;
using System;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;

namespace FontManagerClient
{
    public partial class MainWindow : Window
    {
        private ConfigurationService _configService = null!;
        private AuthService _authService = null!;
        private FontService _fontService = null!;
        private FontInstaller _fontInstaller = null!;
        private bool _isAuthenticated = false;
        public MainWindow()
        {
            InitializeComponent();
            InitializeServices();
            LoadSettings();
        }

        private void InitializeServices()
        {
            _configService = new ConfigurationService();
            string serverUrl = _configService.ServerUrl;

            _authService = new AuthService(serverUrl);
            _fontService = new FontService(serverUrl);
            _fontInstaller = new FontInstaller();

            _isAuthenticated = _authService.IsAuthenticated();
            UpdateLoginButton();

            // Update ServerUrlTextBox with config value
            if (ServerUrlTextBox != null)
            {
                ServerUrlTextBox.Text = serverUrl;
            }
        }

        private async void LoadSettings()
        {
            // Display config file path in status
            UpdateStatus($"Config loaded from: {_configService.ConfigPath}");

            // If already authenticated, load font list automatically
            if (_isAuthenticated)
            {
                UpdateStatus("자동 로그인됨. 폰트 목록 로딩 중...");
                await RefreshInstalledFontsAsync();
            }
        }

        private void UpdateLoginButton()
        {
            if (LoginButton != null)
            {
                LoginButton.Content = _isAuthenticated ? "로그인됨" : "로그인";
                LoginButton.IsEnabled = !_isAuthenticated;
            }
        }

        private async void LoginButton_Click(object sender, RoutedEventArgs e)
        {
            string serverUrl = _configService.ServerUrl;

            // If user changed the URL in the textbox, update config
            if (ServerUrlTextBox != null && ServerUrlTextBox.Text != serverUrl)
            {
                serverUrl = ServerUrlTextBox.Text;
                _configService.SetValue("Server", "Url", serverUrl);
                _configService.Save();
            }

            var loginWindow = new LoginWindow(serverUrl);

            if (loginWindow.ShowDialog() == true)
            {
                _authService = new AuthService(serverUrl);
                _fontService = new FontService(serverUrl);
                _isAuthenticated = _authService.IsAuthenticated();

                if (_isAuthenticated)
                {
                    UpdateLoginButton();
                    UpdateStatus("로그인 성공");
                    // Load font list immediately after login
                    await RefreshInstalledFontsAsync();
                }
            }
        }

        private async void SyncButton_Click(object sender, RoutedEventArgs e)
        {
            await SyncFontsAsync();
        }

        private async Task SyncFontsAsync()
        {
            if (!_isAuthenticated)
            {
                MessageBox.Show("먼저 로그인해주세요.", "알림",
                    MessageBoxButton.OK, MessageBoxImage.Information);
                return;
            }

            UpdateStatus("폰트 동기화 중...");
            ShowSyncProgress(true);

            try
            {
                var accessToken = _authService.GetAccessToken();
                if (accessToken == null)
                {
                    UpdateStatus("액세스 토큰을 가져올 수 없습니다");
                    ShowSyncProgress(false);
                    return;
                }

                // Fetch fonts list
                UpdateSyncProgress(0, "서버에서 폰트 목록 가져오는 중...", "");
                var serverFonts = await _fontService.GetFontsAsync(accessToken);

                // Filter out empty or invalid font entries
                serverFonts = serverFonts
                    .Where(f => !string.IsNullOrEmpty(f.Name) && !string.IsNullOrEmpty(f.FileName))
                    .ToList();

                int totalFonts = serverFonts.Count;

                // Pre-check all installed fonts once (fast lookup with caching)
                UpdateSyncProgress(5, "설치된 폰트 확인 중...", "");
                var installedFonts = await Task.Run(() => _fontInstaller.GetAllInstalledFonts());
                var installedCrcSet = new HashSet<string>(
                    installedFonts.Where(f => !string.IsNullOrEmpty(f.Crc32)).Select(f => f.Crc32),
                    StringComparer.OrdinalIgnoreCase
                );
                var installedFileSet = new HashSet<string>(
                    installedFonts.Select(f => Path.GetFileName(f.FilePath)),
                    StringComparer.OrdinalIgnoreCase
                );

                // Filter fonts that need installation
                var fontsToInstall = serverFonts.Where(font =>
                {
                    if (!string.IsNullOrEmpty(font.FileCrc32) && installedCrcSet.Contains(font.FileCrc32))
                        return false;
                    if (!string.IsNullOrEmpty(font.FileName) && installedFileSet.Contains(font.FileName))
                        return false;
                    return true;
                }).ToList();

                int skippedCount = totalFonts - fontsToInstall.Count;
                int installedCount = 0;
                int processedCount = 0;
                object lockObj = new object();

                Console.WriteLine($"Total fonts: {totalFonts}, Already installed: {skippedCount}, To install: {fontsToInstall.Count}");

                if (fontsToInstall.Count == 0)
                {
                    UpdateSyncProgress(100, "동기화 완료!", $"모든 폰트가 이미 설치되어 있습니다 (건너뜀: {skippedCount})");
                    UpdateStatus($"동기화 완료. 모든 폰트가 이미 설치되어 있습니다.");
                    await Task.Delay(2000);
                    ShowSyncProgress(false);
                    await RefreshInstalledFontsAsync();
                    return;
                }

                // Use SemaphoreSlim to limit concurrent operations
                // Set to 1 for sequential processing to avoid hanging issues
                const int maxConcurrency = 1;
                using var semaphore = new System.Threading.SemaphoreSlim(maxConcurrency);

                var tasks = fontsToInstall.Select(async font =>
                {
                    try
                    {
                        await semaphore.WaitAsync();
                        try
                        {
                            int currentProcessed;
                            lock (lockObj)
                            {
                                processedCount++;
                                currentProcessed = processedCount;
                            }

                            double baseProgress = 10 + ((double)currentProcessed / fontsToInstall.Count * 90);

                            // Only update UI every 5 fonts or on first/last font to reduce UI thread overhead
                            bool shouldUpdateUI = currentProcessed == 1 ||
                                                currentProcessed == fontsToInstall.Count ||
                                                currentProcessed % 5 == 0;

                            if (shouldUpdateUI)
                            {
                                UpdateSyncProgress(
                                    baseProgress,
                                    $"폰트 설치 중 ({currentProcessed}/{fontsToInstall.Count})...",
                                    $"다운로드: {font.Name}"
                                );
                            }

                            // Download font first (outside Task.Run)
                            string tempPath = Path.Combine(Path.GetTempPath(), font.FileName);
                            bool downloaded = false;
                            bool installed = false;

                            try
                            {
                                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Starting download for '{font.Name}' (ID: {font.Id})");

                                downloaded = await _fontService.DownloadFontAsync(
                                    font.Id,
                                    accessToken,
                                    tempPath
                                );

                                if (!downloaded)
                                {
                                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] SKIPPED: Failed to download font '{font.Name}' (ID: {font.Id}) - continuing to next font");
                                    return;
                                }

                                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Download complete for '{font.Name}', starting installation...");

                                // Install font on background thread with timeout protection
                                installed = await Task.Run(() =>
                                {
                                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Installing '{font.Name}' on background thread...");
                                    bool installResult = _fontInstaller.InstallFont(tempPath, font.Name);

                                    // Clean up temp file
                                    try
                                    {
                                        if (File.Exists(tempPath))
                                            File.Delete(tempPath);
                                    }
                                    catch (Exception cleanupEx)
                                    {
                                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Warning: Failed to delete temp file: {cleanupEx.Message}");
                                    }

                                    return installResult;
                                });

                                if (installed)
                                {
                                    lock (lockObj)
                                    {
                                        installedCount++;
                                    }
                                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] ✓ Successfully installed font: {font.Name}");
                                }
                                else
                                {
                                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] SKIPPED: Failed to install font '{font.Name}' - continuing to next font");
                                }
                            }
                            catch (Exception ex)
                            {
                                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] SKIPPED: Error processing font '{font.Name}': {ex.Message} - continuing to next font");
                                // Clean up temp file on error
                                try
                                {
                                    if (File.Exists(tempPath))
                                        File.Delete(tempPath);
                                }
                                catch { }
                            }
                        }
                        finally
                        {
                            semaphore.Release();
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"Critical error in task for font {font.Name}: {ex.Message}");
                        Console.WriteLine($"Stack trace: {ex.StackTrace}");
                    }
                }).ToList();

                try
                {
                    await Task.WhenAll(tasks);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Error in Task.WhenAll: {ex.Message}");
                    Console.WriteLine($"Stack trace: {ex.StackTrace}");

                    // Check for AggregateException with multiple failures
                    if (ex is AggregateException aggEx)
                    {
                        Console.WriteLine($"Multiple task failures ({aggEx.InnerExceptions.Count}):");
                        foreach (var innerEx in aggEx.InnerExceptions)
                        {
                            Console.WriteLine($"  - {innerEx.Message}");
                        }
                    }
                }

                UpdateSyncProgress(100, "동기화 완료!", $"설치됨: {installedCount}, 건너뜀: {skippedCount}");
                UpdateStatus($"동기화 완료. 설치됨: {installedCount}, 건너뜀: {skippedCount}");

                await Task.Delay(2000); // Show completion message for 2 seconds
                ShowSyncProgress(false);

                await RefreshInstalledFontsAsync();
            }
            catch (Exception ex)
            {
                UpdateStatus($"동기화 실패: {ex.Message}");
                ShowSyncProgress(false);
                MessageBox.Show($"동기화 실패: {ex.Message}", "오류",
                    MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }

        private async void RefreshButton_Click(object sender, RoutedEventArgs e)
        {
            await RefreshInstalledFontsAsync();
        }

        private async Task RefreshInstalledFontsAsync()
        {
            UpdateStatus("폰트 목록 새로고침 중...");

            try
            {
                if (!_isAuthenticated)
                {
                    UpdateStatus("폰트를 보려면 로그인하세요");
                    return;
                }

                var accessToken = _authService.GetAccessToken();
                if (accessToken == null)
                {
                    UpdateStatus("인증 토큰을 찾을 수 없습니다. 다시 로그인하세요.");
                    MessageBox.Show("다시 로그인하세요.", "인증 필요",
                        MessageBoxButton.OK, MessageBoxImage.Warning);
                    return;
                }

                Console.WriteLine($"Fetching fonts from server...");
                var serverFonts = await _fontService.GetFontsAsync(accessToken);

                Console.WriteLine($"Received {serverFonts.Count} fonts from server");

                // Filter out empty or invalid font entries
                serverFonts = serverFonts
                    .Where(f => !string.IsNullOrEmpty(f.Name) && !string.IsNullOrEmpty(f.FileName))
                    .ToList();

                Console.WriteLine($"Valid fonts after filtering: {serverFonts.Count}");

                if (serverFonts.Count == 0)
                {
                    UpdateStatus("서버에 사용 가능한 폰트가 없습니다");
                    MessageBox.Show("서버에서 폰트를 찾을 수 없습니다.", "알림",
                        MessageBoxButton.OK, MessageBoxImage.Information);
                    return;
                }

                // Get all installed fonts once (cache for fast lookup)
                var installedFonts = await Task.Run(() => _fontInstaller.GetAllInstalledFonts());

                // Group by CRC32 to handle duplicate fonts (same font in multiple locations)
                var installedFontsByCrc = installedFonts
                    .Where(f => !string.IsNullOrEmpty(f.Crc32))
                    .GroupBy(f => f.Crc32, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

                // Group by filename to handle duplicate fonts
                var installedFontsByName = installedFonts
                    .Where(f => !string.IsNullOrEmpty(Path.GetFileName(f.FilePath)))
                    .GroupBy(f => Path.GetFileName(f.FilePath), StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

                // Update install status and date for each font (fast lookup)
                foreach (var font in serverFonts)
                {
                    // Check by CRC first (more accurate), then by filename
                    FontInstaller.InstalledFontInfo? installedFont = null;

                    if (!string.IsNullOrEmpty(font.FileCrc32) &&
                        installedFontsByCrc.TryGetValue(font.FileCrc32, out var fontByCrc))
                    {
                        installedFont = fontByCrc;
                    }
                    else if (!string.IsNullOrEmpty(font.FileName) &&
                             installedFontsByName.TryGetValue(font.FileName, out var fontByName))
                    {
                        installedFont = fontByName;
                    }

                    if (installedFont != null)
                    {
                        font.InstallStatus = "Installed";
                        font.InstalledDate = installedFont.InstallDate;
                    }
                    else
                    {
                        font.InstallStatus = "Not Installed";
                        font.InstalledDate = null;
                    }
                }

                // Show all fonts in Available Fonts tab
                if (AvailableFontsGrid != null)
                {
                    AvailableFontsGrid.ItemsSource = null; // Clear first
                    AvailableFontsGrid.ItemsSource = serverFonts;
                    Console.WriteLine($"Set AvailableFontsGrid ItemsSource with {serverFonts.Count} items");
                }
                else
                {
                    Console.WriteLine("AvailableFontsGrid is null!");
                }

                // Count installed fonts for status message (use already calculated status)
                int installedCount = serverFonts.Count(f => f.InstallStatus == "Installed");
                int notInstalledCount = serverFonts.Count - installedCount;

                UpdateStatus($"{serverFonts.Count}개 폰트 로드됨 ({installedCount}개 설치됨)");

                // Highlight sync button if there are fonts to install
                UpdateSyncButtonHighlight(notInstalledCount > 0);
            }
            catch (Exception ex)
            {
                UpdateStatus($"새로고침 실패: {ex.Message}");
                Console.WriteLine($"Error in RefreshInstalledFontsAsync: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                MessageBox.Show($"폰트 새로고침 실패: {ex.Message}\n\n자세한 내용은 콘솔을 확인하세요.", "오류",
                    MessageBoxButton.OK, MessageBoxImage.Error);
            }
        }

        private void LogoutButton_Click(object sender, RoutedEventArgs e)
        {
            _authService.Logout();
            _isAuthenticated = false;
            UpdateLoginButton();
            if (AvailableFontsGrid != null)
            {
                AvailableFontsGrid.ItemsSource = null;
            }
            UpdateStatus("로그아웃됨");
        }

        private void AutoLoginCheckBox_Changed(object sender, RoutedEventArgs e)
        {
            // 자동 로그인 설정 저장 (추후 구현)
        }

        private void Window_StateChanged(object sender, EventArgs e)
        {
            if (WindowState == WindowState.Minimized)
            {
                // 시스템 트레이 기능 제거 - 단순히 최소화만 수행
                UpdateStatus("애플리케이션 최소화됨");
            }
        }

        protected override void OnClosing(CancelEventArgs e)
        {
            var result = MessageBox.Show(
                "폰트 관리를 종료하시겠습니까?",
                "종료 확인",
                MessageBoxButton.YesNo,
                MessageBoxImage.Question
            );

            if (result == MessageBoxResult.No)
            {
                e.Cancel = true;
            }

            base.OnClosing(e);
        }

        private void UpdateStatus(string message)
        {
            if (StatusTextBlock != null)
            {
                StatusTextBlock.Text = message;
            }
        }

        private void ShowSyncProgress(bool show)
        {
            if (SyncProgressPanel != null)
            {
                SyncProgressPanel.Visibility = show ? System.Windows.Visibility.Visible : System.Windows.Visibility.Collapsed;
            }

            if (SyncButton != null)
            {
                SyncButton.IsEnabled = !show;
            }
        }

        private void UpdateSyncProgress(double percentage, string mainText, string detailText)
        {
            if (SyncProgressBar != null)
            {
                SyncProgressBar.Value = percentage;
            }

            if (SyncProgressText != null)
            {
                SyncProgressText.Text = mainText;
            }

            if (SyncProgressDetail != null)
            {
                SyncProgressDetail.Text = detailText;
            }
        }

        private void UpdateSyncButtonHighlight(bool hasUpdates)
        {
            if (SyncButton != null)
            {
                if (hasUpdates)
                {
                    // Highlight the button with bold font and different color
                    SyncButton.FontWeight = System.Windows.FontWeights.Bold;
                    SyncButton.Background = new System.Windows.Media.SolidColorBrush(
                        System.Windows.Media.Color.FromRgb(52, 152, 219)); // Blue color
                    SyncButton.Foreground = System.Windows.Media.Brushes.White;
                }
                else
                {
                    // Reset to normal appearance
                    SyncButton.FontWeight = System.Windows.FontWeights.Normal;
                    SyncButton.ClearValue(System.Windows.Controls.Button.BackgroundProperty);
                    SyncButton.ClearValue(System.Windows.Controls.Button.ForegroundProperty);
                }
            }
        }

        private async void InstallFontButton_Click(object sender, RoutedEventArgs e)
        {
            if (sender is not System.Windows.Controls.Button button || button.Tag is not FontInfo font)
                return;

            // Check installation status on background thread
            bool isInstalled = await Task.Run(() =>
            {
                // Check by CRC first, then by filename
                if (_fontInstaller.IsFontInstalledByCrc(font.FileCrc32))
                {
                    return true;
                }

                if (_fontInstaller.IsFontInstalled(font.FileName))
                {
                    return true;
                }

                return false;
            });

            if (isInstalled)
            {
                MessageBox.Show($"폰트 '{font.Name}'은(는) 이미 설치되어 있습니다.", "알림",
                    MessageBoxButton.OK, MessageBoxImage.Information);
                return;
            }

            try
            {
                UpdateStatus($"폰트 설치 중: {font.Name}...");
                button.IsEnabled = false;

                var accessToken = _authService.GetAccessToken();
                if (accessToken == null)
                {
                    MessageBox.Show("먼저 로그인하세요.", "오류",
                        MessageBoxButton.OK, MessageBoxImage.Error);
                    return;
                }

                // Download font first (outside Task.Run)
                string tempPath = Path.Combine(Path.GetTempPath(), font.FileName);
                bool downloaded = await _fontService.DownloadFontAsync(
                    font.Id,
                    accessToken,
                    tempPath
                );

                bool installed = false;
                if (downloaded)
                {
                    // Install on background thread
                    installed = await Task.Run(() =>
                    {
                        bool installResult = _fontInstaller.InstallFont(tempPath, font.Name);

                        // Clean up temp file
                        try
                        {
                            File.Delete(tempPath);
                        }
                        catch { }

                        return installResult;
                    });
                }

                if (installed)
                {
                    UpdateStatus($"폰트 설치 성공: {font.Name}");
                    MessageBox.Show($"폰트 '{font.Name}'을(를) 성공적으로 설치했습니다!", "성공",
                        MessageBoxButton.OK, MessageBoxImage.Information);

                    // Refresh the font list
                    await RefreshInstalledFontsAsync();
                }
                else
                {
                    MessageBox.Show($"폰트 설치 실패: {font.Name}", "오류",
                        MessageBoxButton.OK, MessageBoxImage.Error);
                }
            }
            catch (Exception ex)
            {
                UpdateStatus($"설치 실패: {ex.Message}");
                MessageBox.Show($"폰트 설치 실패: {ex.Message}", "오류",
                    MessageBoxButton.OK, MessageBoxImage.Error);
            }
            finally
            {
                button.IsEnabled = true;
            }
        }
    }
}