using System;
using System.IO;
using System.Security.Cryptography;

namespace FontManagerClient.Services
{
    public static class Crc32Helper
    {
        /// <summary>
        /// Calculate CRC32 checksum of a file
        /// </summary>
        /// <param name="filePath">Path to the file</param>
        /// <returns>CRC32 checksum as uppercase hex string</returns>
        public static string CalculateFileCrc32(string filePath)
        {
            const uint polynomial = 0xEDB88320;
            uint[] table = new uint[256];

            // Build CRC32 table
            for (uint i = 0; i < 256; i++)
            {
                uint crc = i;
                for (int j = 0; j < 8; j++)
                {
                    if ((crc & 1) == 1)
                        crc = (crc >> 1) ^ polynomial;
                    else
                        crc >>= 1;
                }
                table[i] = crc;
            }

            // Calculate CRC32
            uint crc32 = 0xFFFFFFFF;
            using (FileStream fs = File.OpenRead(filePath))
            {
                int byteRead;
                while ((byteRead = fs.ReadByte()) != -1)
                {
                    byte index = (byte)((crc32 & 0xFF) ^ byteRead);
                    crc32 = (crc32 >> 8) ^ table[index];
                }
            }

            crc32 = ~crc32;
            return crc32.ToString("X8");
        }
    }
}
