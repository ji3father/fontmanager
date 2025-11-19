const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ClientVersion = sequelize.define('ClientVersion', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  version: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    validate: {
      // Validate semantic versioning format (e.g., 1.0.0)
      is: /^\d+\.\d+\.\d+$/
    }
  },
  fileName: {
    type: DataTypes.STRING,
    allowNull: false
  },
  filePath: {
    type: DataTypes.STRING,
    allowNull: false
  },
  fileSize: {
    type: DataTypes.BIGINT,
    allowNull: false
  },
  releaseNotes: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  isLatest: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  uploadedBy: {
    type: DataTypes.INTEGER,
    references: {
      model: 'users',
      key: 'id'
    }
  },
  releasedAt: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'client_versions',
  timestamps: true
});

module.exports = ClientVersion;