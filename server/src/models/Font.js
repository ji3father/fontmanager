const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const User = require('./User');

const Font = sequelize.define('Font', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  fileName: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  filePath: {
    type: DataTypes.STRING,
    allowNull: false
  },
  fileSize: {
    type: DataTypes.INTEGER
  },
  fileCrc32: {
    type: DataTypes.STRING,
    allowNull: true,
    comment: 'CRC32 checksum of the font file'
  },
  fontFormats: {
    type: DataTypes.ARRAY(DataTypes.STRING),
    defaultValue: []
  },
  uploadedBy: {
    type: DataTypes.INTEGER,
    references: {
      model: User,
      key: 'id'
    }
  },
  uploadedAt: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'fonts',
  timestamps: true
});

Font.belongsTo(User, { foreignKey: 'uploadedBy', as: 'uploader' });

module.exports = Font;