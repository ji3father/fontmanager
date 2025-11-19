const sequelize = require('../config/database');
const User = require('./User');
const Font = require('./Font');

const db = {
  sequelize,
  User,
  Font
};

module.exports = db;