using Microsoft.Win32;
using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

namespace FontManagerClient.Services
{
    public class FontInstaller
    {
        private const int WM_FONTCHANGE = 0x001D;
        private const int HWND_BROADCAST = 0xffff;

        [DllImport("gdi32.dll")]
        private static extern int AddFontResourceEx(string lpFileName, uint fl, IntPtr pdv);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam);

        private readonly string _userFontsPath;
        private static readonly object _installLock = new object();

        public FontInstaller()
        {
            // 사용자 폰트 디렉토리 경로
            _userFontsPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Microsoft", "Windows", "Fonts"
            );

            Directory.CreateDirectory(_userFontsPath);
        }

        public bool InstallFont(string fontPath, string fontName)
        {
            try
            {
                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Starting installation for: {fontName}");

                string fileName = Path.GetFileName(fontPath);
                string destinationPath = Path.Combine(_userFontsPath, fileName);

                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Source: {fontPath}");
                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Destination: {destinationPath}");

                // Lock to prevent concurrent Win32 API calls that can cause deadlocks
                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Waiting for install lock...");
                lock (_installLock)
                {
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Lock acquired, copying file...");

                    // 폰트 파일 복사
                    File.Copy(fontPath, destinationPath, true);
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] File copied successfully");

                    // 레지스트리에 폰트 등록 (사용자 폰트)
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Registering in registry...");
                    RegisterFontInRegistry(fileName, fontName);
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Registry registration complete");

                    // 시스템에 폰트 리소스 추가 (with timeout to prevent hanging)
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Calling AddFontResourceEx...");

                    int result = 0;
                    var addFontTask = Task.Run(() => AddFontResourceEx(destinationPath, 0, IntPtr.Zero));

                    if (addFontTask.Wait(TimeSpan.FromSeconds(5)))
                    {
                        result = addFontTask.Result;
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] AddFontResourceEx returned: {result}");
                    }
                    else
                    {
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] WARNING: AddFontResourceEx timed out after 5s - skipping but continuing");
                    }

                    if (result == 0)
                    {
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Warning: AddFontResourceEx returned 0 for: {fontName}");
                    }

                    // 시스템에 폰트 변경 알림 (also with timeout)
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Sending WM_FONTCHANGE message...");
                    var sendMessageTask = Task.Run(() => SendMessage((IntPtr)HWND_BROADCAST, WM_FONTCHANGE, IntPtr.Zero, IntPtr.Zero));

                    if (sendMessageTask.Wait(TimeSpan.FromSeconds(2)))
                    {
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] WM_FONTCHANGE sent successfully");
                    }
                    else
                    {
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] WARNING: WM_FONTCHANGE timed out after 2s - skipping but continuing");
                    }

                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] ✓ Font installed successfully: {fontName}");
                }

                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] ERROR: Failed to install font '{fontName}': {ex.Message}");
                Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] [InstallFont] Stack trace: {ex.StackTrace}");
                return false;
            }
        }

        public bool IsFontInstalled(string fontFileName)
        {
            // Check user fonts directory
            string userFontPath = Path.Combine(_userFontsPath, fontFileName);
            if (File.Exists(userFontPath))
                return true;

            // Check system fonts directory
            string systemFontPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                "Fonts",
                fontFileName
            );
            return File.Exists(systemFontPath);
        }

        public bool IsFontInstalledByCrc(string? serverCrc32)
        {
            if (string.IsNullOrEmpty(serverCrc32))
                return false;

            try
            {
                // Check both user fonts directory and system fonts directory
                var fontsDirectories = new List<string>
                {
                    _userFontsPath, // User fonts: %LOCALAPPDATA%\Microsoft\Windows\Fonts
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Fonts") // System fonts: C:\Windows\Fonts
                };

                foreach (var fontsDir in fontsDirectories)
                {
                    if (!Directory.Exists(fontsDir))
                        continue;

                    var fontFiles = Directory.GetFiles(fontsDir, "*.*", SearchOption.TopDirectoryOnly)
                        .Where(f => {
                            var ext = Path.GetExtension(f).ToLower();
                            return ext == ".ttf" || ext == ".otf" || ext == ".ttc";
                        });

                    foreach (var fontFile in fontFiles)
                    {
                        try
                        {
                            string installedCrc = Crc32Helper.CalculateFileCrc32(fontFile);
                            if (installedCrc.Equals(serverCrc32, StringComparison.OrdinalIgnoreCase))
                            {
                                Console.WriteLine($"Font already installed with matching CRC: {Path.GetFileName(fontFile)} in {fontsDir} [CRC: {installedCrc}]");
                                return true;
                            }
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"Error calculating CRC for {fontFile}: {ex.Message}");
                        }
                    }
                }

                return false;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error checking installed fonts by CRC: {ex.Message}");
                return false;
            }
        }

        public string GetInstalledFontPath(string fontFileName)
        {
            // Check user fonts directory first
            string userFontPath = Path.Combine(_userFontsPath, fontFileName);
            if (File.Exists(userFontPath))
                return userFontPath;

            // Check system fonts directory
            string systemFontPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                "Fonts",
                fontFileName
            );
            if (File.Exists(systemFontPath))
                return systemFontPath;

            return string.Empty;
        }

        public DateTime? GetFontInstallDate(string fontFileName)
        {
            // Check user fonts directory first
            string userFontPath = Path.Combine(_userFontsPath, fontFileName);
            if (File.Exists(userFontPath))
                return File.GetCreationTime(userFontPath);

            // Check system fonts directory
            string systemFontPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                "Fonts",
                fontFileName
            );
            if (File.Exists(systemFontPath))
                return File.GetCreationTime(systemFontPath);

            return null;
        }

        public class InstalledFontInfo
        {
            public string FilePath { get; set; } = string.Empty;
            public string Crc32 { get; set; } = string.Empty;
            public DateTime InstallDate { get; set; }
        }

        public List<InstalledFontInfo> GetAllInstalledFonts()
        {
            var installedFonts = new System.Collections.Concurrent.ConcurrentBag<InstalledFontInfo>();

            try
            {
                var fontsDirectories = new List<string>
                {
                    _userFontsPath,
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Fonts")
                };

                foreach (var fontsDir in fontsDirectories)
                {
                    if (!Directory.Exists(fontsDir))
                        continue;

                    var fontFiles = Directory.GetFiles(fontsDir, "*.*", SearchOption.TopDirectoryOnly)
                        .Where(f => {
                            var ext = Path.GetExtension(f).ToLower();
                            return ext == ".ttf" || ext == ".otf" || ext == ".ttc";
                        })
                        .ToList();

                    // Parallel processing for CRC32 calculation (CPU-bound operation)
                    Parallel.ForEach(fontFiles, new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount }, fontFile =>
                    {
                        try
                        {
                            string crc = Crc32Helper.CalculateFileCrc32(fontFile);
                            DateTime installDate = File.GetCreationTime(fontFile);

                            installedFonts.Add(new InstalledFontInfo
                            {
                                FilePath = fontFile,
                                Crc32 = crc,
                                InstallDate = installDate
                            });
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"Error processing {fontFile}: {ex.Message}");
                        }
                    });
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error getting installed fonts: {ex.Message}");
            }

            return installedFonts.ToList();
        }

        public DateTime? GetFontInstallDateByCrc(string? serverCrc32)
        {
            if (string.IsNullOrEmpty(serverCrc32))
                return null;

            try
            {
                var fontsDirectories = new List<string>
                {
                    _userFontsPath,
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Fonts")
                };

                foreach (var fontsDir in fontsDirectories)
                {
                    if (!Directory.Exists(fontsDir))
                        continue;

                    var fontFiles = Directory.GetFiles(fontsDir, "*.*", SearchOption.TopDirectoryOnly)
                        .Where(f => {
                            var ext = Path.GetExtension(f).ToLower();
                            return ext == ".ttf" || ext == ".otf" || ext == ".ttc";
                        });

                    foreach (var fontFile in fontFiles)
                    {
                        try
                        {
                            string installedCrc = Crc32Helper.CalculateFileCrc32(fontFile);
                            if (installedCrc.Equals(serverCrc32, StringComparison.OrdinalIgnoreCase))
                            {
                                return File.GetCreationTime(fontFile);
                            }
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"Error calculating CRC for {fontFile}: {ex.Message}");
                        }
                    }
                }

                return null;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error getting font install date by CRC: {ex.Message}");
                return null;
            }
        }

        public string? GetInstalledFontPathByCrc(string? serverCrc32)
        {
            if (string.IsNullOrEmpty(serverCrc32))
                return null;

            try
            {
                // Check both user fonts directory and system fonts directory
                var fontsDirectories = new List<string>
                {
                    _userFontsPath, // User fonts
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Fonts") // System fonts
                };

                foreach (var fontsDir in fontsDirectories)
                {
                    if (!Directory.Exists(fontsDir))
                        continue;

                    var fontFiles = Directory.GetFiles(fontsDir, "*.*", SearchOption.TopDirectoryOnly)
                        .Where(f => {
                            var ext = Path.GetExtension(f).ToLower();
                            return ext == ".ttf" || ext == ".otf" || ext == ".ttc";
                        });

                    foreach (var fontFile in fontFiles)
                    {
                        try
                        {
                            string installedCrc = Crc32Helper.CalculateFileCrc32(fontFile);
                            if (installedCrc.Equals(serverCrc32, StringComparison.OrdinalIgnoreCase))
                            {
                                return fontFile;
                            }
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"Error calculating CRC for {fontFile}: {ex.Message}");
                        }
                    }
                }

                return null;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error finding font path by CRC: {ex.Message}");
                return null;
            }
        }

        private void RegisterFontInRegistry(string fileName, string fontName)
        {
            try
            {
                // 사용자 폰트는 HKCU\Software\Microsoft\Windows NT\CurrentVersion\Fonts에 등록
                using var key = Registry.CurrentUser.OpenSubKey(
                    @"Software\Microsoft\Windows NT\CurrentVersion\Fonts",
                    true
                );

                if (key != null)
                {
                    // 폰트 이름에 확장자 타입 추가 (예: "Font Name (TrueType)")
                    string extension = Path.GetExtension(fileName).ToLower();
                    string fontType = extension switch
                    {
                        ".ttf" => "TrueType",
                        ".ttc" => "TrueType",
                        ".otf" => "OpenType",
                        _ => "TrueType"
                    };

                    string registryName = $"{fontName} ({fontType})";

                    // 사용자 폰트는 파일명만 저장 (경로 없음)
                    key.SetValue(registryName, fileName, RegistryValueKind.String);
                    Console.WriteLine($"Registered in registry: {registryName} -> {fileName}");
                }
                else
                {
                    Console.WriteLine("Failed to open registry key");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Failed to register font in registry: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
            }
        }

        public void UninstallFont(string fontFileName, string fontName)
        {
            try
            {
                string fontPath = Path.Combine(_userFontsPath, fontFileName);

                if (File.Exists(fontPath))
                {
                    // 레지스트리에서 제거
                    using var key = Registry.CurrentUser.OpenSubKey(
                        @"Software\Microsoft\Windows NT\CurrentVersion\Fonts",
                        true
                    );

                    if (key != null)
                    {
                        // 폰트 타입 추가된 이름으로 삭제
                        string extension = Path.GetExtension(fontFileName).ToLower();
                        string fontType = extension switch
                        {
                            ".ttf" => "TrueType",
                            ".ttc" => "TrueType",
                            ".otf" => "OpenType",
                            ".woff" or ".woff2" => "Web Open Font Format",
                            _ => "TrueType"
                        };

                        string registryName = $"{fontName} ({fontType})";
                        key.DeleteValue(registryName, false);
                        Console.WriteLine($"Removed from registry: {registryName}");
                    }

                    // 파일 삭제
                    File.Delete(fontPath);

                    // 시스템에 폰트 변경 알림
                    SendMessage((IntPtr)HWND_BROADCAST, WM_FONTCHANGE, IntPtr.Zero, IntPtr.Zero);

                    Console.WriteLine($"Font uninstalled: {fontName}");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Failed to uninstall font: {ex.Message}");
            }
        }
    }
}