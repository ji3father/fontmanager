using Newtonsoft.Json;
using System;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;

namespace FontManagerClient.Services
{
    public class AuthService
    {
        private readonly string _serverUrl;
        private readonly string _credentialsPath;
        private readonly HttpClient _httpClient;
        private string? _authToken;

        public AuthService(string serverUrl)
        {
            _serverUrl = serverUrl;
            _httpClient = new HttpClient();
            _credentialsPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "FontManager",
                "credentials.json"
            );

            Directory.CreateDirectory(Path.GetDirectoryName(_credentialsPath)!);
            LoadCredentials();
        }

        public async Task<bool> LoginAsync(string username, string password)
        {
            try
            {
                var loginData = new
                {
                    username,
                    password
                };

                var json = JsonConvert.SerializeObject(loginData);
                var content = new StringContent(json, Encoding.UTF8, "application/json");

                var response = await _httpClient.PostAsync($"{_serverUrl}/auth/login", content);

                if (!response.IsSuccessStatusCode)
                {
                    return false;
                }

                var responseData = await response.Content.ReadAsStringAsync();
                var result = JsonConvert.DeserializeObject<LoginResponse>(responseData);

                if (result?.Token != null)
                {
                    _authToken = result.Token;
                    SaveCredentials();
                    return true;
                }

                return false;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Login failed: {ex.Message}");
                return false;
            }
        }

        public async Task<bool> RegisterAsync(string username, string password, string email, string name)
        {
            try
            {
                var registerData = new
                {
                    username,
                    password,
                    email,
                    name
                };

                var json = JsonConvert.SerializeObject(registerData);
                var content = new StringContent(json, Encoding.UTF8, "application/json");

                var response = await _httpClient.PostAsync($"{_serverUrl}/auth/register", content);

                if (!response.IsSuccessStatusCode)
                {
                    var errorData = await response.Content.ReadAsStringAsync();
                    Console.WriteLine($"Registration failed: {errorData}");
                    return false;
                }

                var responseData = await response.Content.ReadAsStringAsync();
                var result = JsonConvert.DeserializeObject<LoginResponse>(responseData);

                if (result?.Token != null)
                {
                    _authToken = result.Token;
                    SaveCredentials();
                    return true;
                }

                return false;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Registration failed: {ex.Message}");
                return false;
            }
        }

        public string? GetAccessToken()
        {
            return _authToken;
        }

        public bool IsAuthenticated()
        {
            return !string.IsNullOrEmpty(_authToken);
        }

        public void Logout()
        {
            if (File.Exists(_credentialsPath))
            {
                File.Delete(_credentialsPath);
            }
            _authToken = null;
        }

        private void SaveCredentials()
        {
            var credentials = new { Token = _authToken };
            var json = JsonConvert.SerializeObject(credentials);
            File.WriteAllText(_credentialsPath, json);
        }

        private void LoadCredentials()
        {
            if (!File.Exists(_credentialsPath))
                return;

            try
            {
                var json = File.ReadAllText(_credentialsPath);
                var credentials = JsonConvert.DeserializeObject<TokenResponse>(json);
                _authToken = credentials?.Token;
            }
            catch
            {
                _authToken = null;
            }
        }

        private class LoginResponse
        {
            public string? Token { get; set; }
            public UserInfo? User { get; set; }
        }

        private class UserInfo
        {
            public int Id { get; set; }
            public string Username { get; set; } = string.Empty;
            public string Email { get; set; } = string.Empty;
            public string Name { get; set; } = string.Empty;
        }

        private class TokenResponse
        {
            public string? Token { get; set; }
        }
    }
}