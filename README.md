# Viyond Loyalty Card

Kartu stempel digital dengan halaman pelanggan di `/` dan panel kasir di `/kasir`.

Atur `KASIR_WEBHOOK_TEST_URL` dan `KASIR_WEBHOOK_PROD_URL` sesuai lingkungan. Logika di `lib/kasir-submit.ts` membedakan transaksi terkonfirmasi, tertunda dan gagal.

## Menjalankan aplikasi

Gunakan Node.js 24 dan npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Buka [localhost:3000](http://localhost:3000).

Simpan konfigurasi lokal di `.env.local`. Beberapa rute punya alamat webhook bawaan. Periksa tujuan di kode sebelum mengirim formulir dan gunakan data fiktif untuk pengujian.

## Pemeriksaan

- `npm test` menjalankan tes lokal tanpa menghubungi layanan eksternal.
- `npm run typecheck` memeriksa tipe TypeScript.
- `npm run build` membuat versi produksi untuk dijalankan dengan `npm start`.
