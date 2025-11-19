using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading.Tasks;

namespace FontManagerClient.Services
{
    public class FontInfo
    {
        [JsonProperty("id")]
        public int Id { get; set; }

        [JsonProperty("name")]
        public string Name { get; set; } = string.Empty;

        [JsonProperty("fileName")]
        public string FileName { get; set; } = string.Empty;

        [JsonProperty("fileSize")]
        public int FileSize { get; set; }

        [JsonProperty("fileCrc32")]
        public string? FileCrc32 { get; set; }

        [JsonProperty("uploadedAt")]
        public DateTime UploadedAt { get; set; }

        public string InstallStatus { get; set; } = "Not Installed";

        public string InstalledPath { get; set; } = string.Empty;

        public DateTime? InstalledDate { get; set; }

        public bool IsNew => InstalledDate.HasValue &&
                            InstalledDate.Value.Date == DateTime.Today;

        public string NewBadge => IsNew ? "NEW" : "";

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

    public class FontService
    {
        private readonly HttpClient _httpClient;
        private readonly string _serverUrl;

        public FontService(string serverUrl)
        {
            _serverUrl = serverUrl;
            _httpClient = new HttpClient
            {
                Timeout = TimeSpan.FromSeconds(30) // 30 seconds timeout - skip if download takes too long
            };
        }

        public async Task<List<FontInfo>> GetFontsAsync(string accessToken)
        {
            try
            {
                _httpClient.DefaultRequestHeaders.Authorization =
                    new AuthenticationHeaderValue("Bearer", accessToken);

                // Request all fonts by setting a large limit
                var response = await _httpClient.GetAsync($"{_serverUrl}/api/fonts?limit=10000");

                if (!response.IsSuccessStatusCode)
                {
                    var errorContent = await response.Content.ReadAsStringAsync();
                    Console.WriteLine($"Failed to get fonts: {response.StatusCode} - {errorContent}");
                    return new List<FontInfo>();
                }

                var content = await response.Content.ReadAsStringAsync();
                Console.WriteLine($"Fonts API Response: {content}");

                var result = JsonConvert.DeserializeObject<FontsResponse>(content);

                if (result?.Fonts != null)
                {
                    Console.WriteLine($"Successfully parsed {result.Fonts.Count} fonts");
                }

                return result?.Fonts ?? new List<FontInfo>();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Failed to get fonts: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                return new List<FontInfo>();
            }
        }

        public async Task<bool> DownloadFontAsync(int fontId, string accessToken, string destinationPath)
        {
            const int maxRetries = 2;
            int retryCount = 0;

            while (retryCount < maxRetries)
            {
                try
                {
                    _httpClient.DefaultRequestHeaders.Authorization =
                        new AuthenticationHeaderValue("Bearer", accessToken);

                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Downloading font ID {fontId} (attempt {retryCount + 1}/{maxRetries})...");

                    // Use HttpCompletionOption.ResponseHeadersRead to start reading immediately
                    using var response = await _httpClient.GetAsync(
                        $"{_serverUrl}/api/fonts/{fontId}/download",
                        HttpCompletionOption.ResponseHeadersRead
                    );

                    if (!response.IsSuccessStatusCode)
                    {
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Download failed with status: {response.StatusCode}");
                        retryCount++;
                        if (retryCount < maxRetries)
                        {
                            await Task.Delay(500);
                            continue;
                        }
                        return false;
                    }

                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Response received, streaming to disk...");

                    // Stream directly to file to avoid memory issues with large fonts
                    using var contentStream = await response.Content.ReadAsStreamAsync();
                    using var fileStream = new FileStream(destinationPath, FileMode.Create, FileAccess.Write, FileShare.None, 8192, true);

                    await contentStream.CopyToAsync(fileStream);
                    await fileStream.FlushAsync();

                    var fileInfo = new FileInfo(destinationPath);
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Downloaded {fileInfo.Length} bytes for font ID {fontId} to {destinationPath}");

                    return true;
                }
                catch (TaskCanceledException ex)
                {
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Download timeout (30s) for font ID {fontId}: {ex.Message} - SKIPPING");
                    // Clean up partial file
                    try
                    {
                        if (File.Exists(destinationPath))
                            File.Delete(destinationPath);
                    }
                    catch { }
                    return false;
                }
                catch (HttpRequestException ex)
                {
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Network error downloading font ID {fontId}: {ex.Message}");
                    // Clean up partial file
                    try
                    {
                        if (File.Exists(destinationPath))
                            File.Delete(destinationPath);
                    }
                    catch { }

                    retryCount++;
                    if (retryCount < maxRetries)
                    {
                        Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Retrying download (attempt {retryCount + 1}/{maxRetries})...");
                        await Task.Delay(500);
                        continue;
                    }
                    return false;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[{DateTime.Now:HH:mm:ss}] Failed to download font ID {fontId}: {ex.Message}");
                    Console.WriteLine($"Stack trace: {ex.StackTrace}");
                    // Clean up partial file
                    try
                    {
                        if (File.Exists(destinationPath))
                            File.Delete(destinationPath);
                    }
                    catch { }
                    return false;
                }
            }

            return false;
        }

        private class FontsResponse
        {
            [JsonProperty("fonts")]
            public List<FontInfo> Fonts { get; set; } = new();
        }
    }
}