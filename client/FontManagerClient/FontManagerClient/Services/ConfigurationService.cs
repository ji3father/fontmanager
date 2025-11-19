using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace FontManagerClient.Services
{
    public class ConfigurationService
    {
        private readonly Dictionary<string, Dictionary<string, string>> _config;
        private readonly string _configPath;

        public ConfigurationService()
        {
            _config = new Dictionary<string, Dictionary<string, string>>(StringComparer.OrdinalIgnoreCase);

            // 실행 파일 위치의 config.ini를 먼저 찾고, 없으면 AppData 폴더에서 찾음
            var exePath = Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location);
            var exeConfigPath = Path.Combine(exePath!, "config.ini");

            var appDataPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "FontManager",
                "config.ini"
            );

            if (File.Exists(exeConfigPath))
            {
                _configPath = exeConfigPath;
            }
            else if (File.Exists(appDataPath))
            {
                _configPath = appDataPath;
            }
            else
            {
                // 기본 설정 파일을 AppData에 생성
                Directory.CreateDirectory(Path.GetDirectoryName(appDataPath)!);
                _configPath = appDataPath;
                CreateDefaultConfig();
            }

            LoadConfig();
        }

        private void CreateDefaultConfig()
        {
            var defaultConfig = @"[Server]
Url=http://localhost:3000

[Client]
AutoSync=true
SyncInterval=3600
";
            File.WriteAllText(_configPath, defaultConfig);
        }

        private void LoadConfig()
        {
            if (!File.Exists(_configPath))
                return;

            string? currentSection = null;

            foreach (var line in File.ReadAllLines(_configPath))
            {
                var trimmedLine = line.Trim();

                // 빈 줄이나 주석은 건너뛰기
                if (string.IsNullOrWhiteSpace(trimmedLine) || trimmedLine.StartsWith(";") || trimmedLine.StartsWith("#"))
                    continue;

                // 섹션 헤더
                if (trimmedLine.StartsWith("[") && trimmedLine.EndsWith("]"))
                {
                    currentSection = trimmedLine.Substring(1, trimmedLine.Length - 2);
                    if (!_config.ContainsKey(currentSection))
                    {
                        _config[currentSection] = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    }
                    continue;
                }

                // 키=값 쌍
                if (currentSection != null && trimmedLine.Contains("="))
                {
                    var parts = trimmedLine.Split(new[] { '=' }, 2);
                    if (parts.Length == 2)
                    {
                        var key = parts[0].Trim();
                        var value = parts[1].Trim();
                        _config[currentSection][key] = value;
                    }
                }
            }
        }

        public string GetValue(string section, string key, string defaultValue = "")
        {
            if (_config.TryGetValue(section, out var sectionData))
            {
                if (sectionData.TryGetValue(key, out var value))
                {
                    return value;
                }
            }
            return defaultValue;
        }

        public bool GetBoolValue(string section, string key, bool defaultValue = false)
        {
            var value = GetValue(section, key);
            if (bool.TryParse(value, out var result))
            {
                return result;
            }
            return defaultValue;
        }

        public int GetIntValue(string section, string key, int defaultValue = 0)
        {
            var value = GetValue(section, key);
            if (int.TryParse(value, out var result))
            {
                return result;
            }
            return defaultValue;
        }

        public void SetValue(string section, string key, string value)
        {
            if (!_config.ContainsKey(section))
            {
                _config[section] = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            }
            _config[section][key] = value;
        }

        public void Save()
        {
            var lines = new List<string>();

            foreach (var section in _config)
            {
                lines.Add($"[{section.Key}]");
                foreach (var kvp in section.Value)
                {
                    lines.Add($"{kvp.Key}={kvp.Value}");
                }
                lines.Add("");
            }

            File.WriteAllLines(_configPath, lines);
        }

        public string ServerUrl => GetValue("Server", "Url", "http://localhost:3000");
        public bool AutoSync => GetBoolValue("Client", "AutoSync", true);
        public int SyncInterval => GetIntValue("Client", "SyncInterval", 3600);

        public string ConfigPath => _configPath;
    }
}
