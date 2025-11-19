using Newtonsoft.Json;
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Threading.Tasks;

namespace FontManagerClient.Services
{
    public class VersionInfo
    {
        [JsonProperty("version")]
        public string Version { get; set; } = string.Empty;

        [JsonProperty("releaseNotes")]
        public string ReleaseNotes { get; set; } = string.Empty;

        [JsonProperty("fileSize")]
        public long FileSize { get; set; }

        [JsonProperty("releasedAt")]
        public DateTime ReleasedAt { get; set; }

        public string FileSizeFormatted
        {
            get
            {
                if (FileSize < 1024)
                    return $"{FileSize} B";
                else if (FileSize < 1024 * 1024)
                    return $"{FileSize / 1024.0:F1} KB";
                else
                    return $"{FileSize / (1024.0 * 1024.0):F1} MB";
            }
        }
    }

    public class UpdateService
    {
        private readonly HttpClient _httpClient;
        private readonly string _serverUrl;

        public UpdateService(string serverUrl)
        {
            _serverUrl = serverUrl;
            _httpClient = new HttpClient();
        }

        public string GetCurrentVersion()
        {
            var assembly = Assembly.GetExecutingAssembly();
            var version = assembly.GetName().Version;
            return version != null ? $"{version.Major}.{version.Minor}.{version.Build}" : "1.0.0";
        }

        public async Task<VersionInfo?> CheckForUpdatesAsync()
        {
            try
            {
                var response = await _httpClient.GetAsync($"{_serverUrl}/api/versions/latest");

                if (!response.IsSuccessStatusCode)
                {
                    Console.WriteLine($"Failed to check for updates: {response.StatusCode}");
                    return null;
                }

                var content = await response.Content.ReadAsStringAsync();
                var latestVersion = JsonConvert.DeserializeObject<VersionInfo>(content);

                if (latestVersion == null)
                    return null;

                // Compare versions
                var currentVersion = GetCurrentVersion();
                if (CompareVersions(latestVersion.Version, currentVersion) > 0)
                {
                    return latestVersion;
                }

                return null; // Already up to date
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Failed to check for updates: {ex.Message}");
                return null;
            }
        }

        public async Task<string?> DownloadUpdateAsync(string version, IProgress<double>? progress = null)
        {
            try
            {
                // Get version ID by fetching all versions and finding matching one
                var versionsResponse = await _httpClient.GetAsync($"{_serverUrl}/api/versions");
                if (!versionsResponse.IsSuccessStatusCode)
                    return null;

                var versionsContent = await versionsResponse.Content.ReadAsStringAsync();
                var versions = JsonConvert.DeserializeObject<VersionDetailInfo[]>(versionsContent);

                var targetVersion = Array.Find(versions ?? Array.Empty<VersionDetailInfo>(),
                    v => v.Version == version);

                if (targetVersion == null)
                    return null;

                // Download the update
                var response = await _httpClient.GetAsync(
                    $"{_serverUrl}/api/versions/{targetVersion.Id}/download",
                    HttpCompletionOption.ResponseHeadersRead);

                if (!response.IsSuccessStatusCode)
                    return null;

                var tempPath = Path.Combine(Path.GetTempPath(), $"FontManagerUpdate-{version}.exe");

                using (var contentStream = await response.Content.ReadAsStreamAsync())
                using (var fileStream = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None, 8192, true))
                {
                    var totalBytes = response.Content.Headers.ContentLength ?? -1L;
                    var totalBytesRead = 0L;
                    var buffer = new byte[8192];
                    var bytesRead = 0;

                    while ((bytesRead = await contentStream.ReadAsync(buffer, 0, buffer.Length)) != 0)
                    {
                        await fileStream.WriteAsync(buffer, 0, bytesRead);
                        totalBytesRead += bytesRead;

                        if (totalBytes > 0 && progress != null)
                        {
                            progress.Report((double)totalBytesRead / totalBytes * 100);
                        }
                    }
                }

                return tempPath;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Failed to download update: {ex.Message}");
                return null;
            }
        }

        public void InstallUpdate(string installerPath)
        {
            try
            {
                // Create a batch script to run the installer and close this app
                var batchPath = Path.Combine(Path.GetTempPath(), "update_fontmanager.bat");
                var batchContent = $@"@echo off
echo Installing Font Manager update...
timeout /t 2 /nobreak > nul
start """" ""{installerPath}""
exit";

                File.WriteAllText(batchPath, batchContent);

                // Start the batch script
                var processInfo = new ProcessStartInfo
                {
                    FileName = batchPath,
                    CreateNoWindow = true,
                    UseShellExecute = true
                };

                Process.Start(processInfo);

                // Exit the application
                Environment.Exit(0);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Failed to install update: {ex.Message}");
                throw;
            }
        }

        private int CompareVersions(string v1, string v2)
        {
            var parts1 = v1.Split('.');
            var parts2 = v2.Split('.');

            for (int i = 0; i < Math.Min(parts1.Length, parts2.Length); i++)
            {
                if (!int.TryParse(parts1[i], out int num1))
                    num1 = 0;
                if (!int.TryParse(parts2[i], out int num2))
                    num2 = 0;

                if (num1 > num2) return 1;
                if (num1 < num2) return -1;
            }

            return parts1.Length.CompareTo(parts2.Length);
        }

        private class VersionDetailInfo
        {
            [JsonProperty("id")]
            public int Id { get; set; }

            [JsonProperty("version")]
            public string Version { get; set; } = string.Empty;
        }
    }
}