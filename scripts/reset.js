// Menghapus database & berkas unggahan (kembali ke data awal pada start berikutnya)
const fs = require('fs'), path = require('path');
const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.rmSync(dir, { recursive: true, force: true });
console.log('Data dihapus:', dir);
