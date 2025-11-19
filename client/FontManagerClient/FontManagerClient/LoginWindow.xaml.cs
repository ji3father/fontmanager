using FontManagerClient.Services;
using System;
using System.Windows;

namespace FontManagerClient
{
    public partial class LoginWindow : Window
    {
        private readonly AuthService _authService;
        private readonly string _serverUrl;

        public LoginWindow(string serverUrl)
        {
            InitializeComponent();
            _serverUrl = serverUrl;
            _authService = new AuthService(serverUrl);
        }

        private void ShowRegisterButton_Click(object sender, RoutedEventArgs e)
        {
            LoginPanel.Visibility = Visibility.Collapsed;
            RegisterPanel.Visibility = Visibility.Visible;
            StatusTextBlock.Text = "";
        }

        private void ShowLoginButton_Click(object sender, RoutedEventArgs e)
        {
            LoginPanel.Visibility = Visibility.Visible;
            RegisterPanel.Visibility = Visibility.Collapsed;
            StatusTextBlock.Text = "";
        }

        private async void LoginButton_Click(object sender, RoutedEventArgs e)
        {
            var username = UsernameTextBox.Text.Trim();
            var password = PasswordBox.Password;

            if (string.IsNullOrEmpty(username) || string.IsNullOrEmpty(password))
            {
                StatusTextBlock.Text = "아이디와 비밀번호를 입력해주세요.";
                return;
            }

            StatusTextBlock.Text = "로그인 중...";
            StatusTextBlock.Foreground = System.Windows.Media.Brushes.Blue;

            bool success = await _authService.LoginAsync(username, password);

            if (success)
            {
                DialogResult = true;
                Close();
            }
            else
            {
                StatusTextBlock.Text = "로그인 실패. 아이디 또는 비밀번호를 확인해주세요.";
                StatusTextBlock.Foreground = System.Windows.Media.Brushes.Red;
            }
        }

        private async void RegisterButton_Click(object sender, RoutedEventArgs e)
        {
            var username = RegisterUsernameTextBox.Text.Trim();
            var password = RegisterPasswordBox.Password;
            var email = RegisterEmailTextBox.Text.Trim();
            var name = RegisterNameTextBox.Text.Trim();

            if (string.IsNullOrEmpty(username) || string.IsNullOrEmpty(password) ||
                string.IsNullOrEmpty(email) || string.IsNullOrEmpty(name))
            {
                StatusTextBlock.Text = "모든 필드를 입력해주세요.";
                StatusTextBlock.Foreground = System.Windows.Media.Brushes.Red;
                return;
            }

            if (password.Length < 6)
            {
                StatusTextBlock.Text = "비밀번호는 최소 6자 이상이어야 합니다.";
                StatusTextBlock.Foreground = System.Windows.Media.Brushes.Red;
                return;
            }

            StatusTextBlock.Text = "회원가입 중...";
            StatusTextBlock.Foreground = System.Windows.Media.Brushes.Blue;

            bool success = await _authService.RegisterAsync(username, password, email, name);

            if (success)
            {
                MessageBox.Show("회원가입이 완료되었습니다!", "성공",
                    MessageBoxButton.OK, MessageBoxImage.Information);
                DialogResult = true;
                Close();
            }
            else
            {
                StatusTextBlock.Text = "회원가입 실패. 이미 사용 중인 아이디 또는 이메일일 수 있습니다.";
                StatusTextBlock.Foreground = System.Windows.Media.Brushes.Red;
            }
        }
    }
}