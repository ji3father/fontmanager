const express = require('express');
const cors = require('cors');
const session = require('express-session');
const path = require('path');
const passport = require('./config/passport');
const db = require('./models');
const FontWatcher = require('./services/fontWatcher');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files
app.use(express.static(path.join(__dirname, '../public')));

// Session
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000 // 24시간
  }
}));

// Passport
app.use(passport.initialize());
app.use(passport.session());

// Routes
app.use('/auth', require('./routes/auth'));
app.use('/api/fonts', require('./routes/fonts'));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Serve index.html for all other GET routes (SPA support)
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/auth') && !req.path.startsWith('/health')) {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  } else {
    next();
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

// Database 연결 및 서버 시작
const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // 데이터베이스 연결
    await db.sequelize.authenticate();
    console.log('Database connected');

    // 테이블 동기화
    await db.sequelize.sync({ alter: true });
    console.log('Database synchronized');

    // Font Watcher 초기화
    const fontWatcher = new FontWatcher(process.env.FONTS_DIR);
    await fontWatcher.initialize();

    // 서버 시작
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

module.exports = app;