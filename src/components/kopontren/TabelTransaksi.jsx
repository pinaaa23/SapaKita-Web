import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, FileSpreadsheet, Download, Receipt, Ticket } from 'lucide-react';
import { formatRupiah, formatTanggal } from '../../utils/formatKopontren';
import { exportToPDF } from '../../utils/exportUtils';
import { useAuth } from '../../context/AuthContext';
import { VOUCHER_CODE_LENGTH } from '../../config/voucherConfig';
import EmptyState from './EmptyState';

export default function TabelTransaksi({
  transaksiList = [],
  metodeFilter = 'Semua',
  onMetodeFilterChange,
  pencarian = '',
  onPencarianChange,
  periode = 'harian',
  tanggal = new Date(),
  isLoading = false,
}) {
  const navigate = useNavigate();
  const { uptName, userName, roleLabel } = useAuth();

  const handleRowClick = (id) => {
    navigate(`/kopontren/struk/${id}`);
  };

  const validTransaksiList = Array.isArray(transaksiList)
    ? transaksiList.filter(Boolean)
    : [];

  const totalNominal = validTransaksiList.reduce(
    (acc, curr) => acc + Number(curr?.paket?.harga || curr?.paket?.total || 0),
    0
  );

  const getMetodeBadge = (metode) => {
    if (metode === 'Tunai') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    return 'bg-slate-50 text-slate-700 border-slate-200';
  };

  const maskVoucher = (code) => {
    if (!code) return '-';
    const str = String(code).trim();
    if (!str) return '-';
    if (str.startsWith('PAS-')) return str;
    const suffix = str.length >= 2 ? str.slice(-2) : str;
    const defaultMaskLen = Math.max(VOUCHER_CODE_LENGTH - 2, 3);
    const maskedLength = str.length > suffix.length ? str.length - suffix.length : defaultMaskLen;
    return `PAS-${'•'.repeat(Math.max(maskedLength, 1))}-${suffix}`;
  };

  const getPeriodeLabel = (per, tgl) => {
    const d = new Date(tgl || Date.now());
    if (per === 'harian') {
      return `Harian (${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })})`;
    }
    if (per === 'bulanan') {
      return `Bulanan (${d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })})`;
    }
    if (per === 'tahunan') {
      return `Tahunan (${d.getFullYear()})`;
    }
    return 'Semua Periode';
  };

  const handleExportPDF = () => {
    if (!validTransaksiList || validTransaksiList.length === 0) {
      alert('Tidak ada data untuk diekspor ke PDF.');
      return;
    }

    const headers = [
      'ID TRANSAKSI',
      'WAKTU',
      'NAMA PELANGGAN',
      'NIS Santri',
      'KETERANGAN PAKET',
      'KODE VOUCHER',
      'METODE',
      'NOMINAL',
    ];

    const rows = validTransaksiList.map((item) => [
      item?.id || '-',
      formatTanggal(item?.waktu, true),
      item?.napi?.nama || '-',
      item?.napi?.id || '-',
      item?.paket?.nama || '-',
      maskVoucher(item?.kodeVoucher),
      item?.metode || 'Tunai',
      formatRupiah(item?.paket?.harga || item?.paket?.total || 0),
    ]);

    const summaryMetrics = [
      { label: 'JUMLAH TRANSAKSI', value: `${validTransaksiList.length} Transaksi` },
      { label: 'TOTAL PEMASUKAN', value: formatRupiah(totalNominal) },
    ];

    const branchName = uptName || 'UPT Cipinang';
    const cleanBranch = branchName.replace(/\s+/g, '_');
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `Laporan_Kopontren_${cleanBranch}_${periode}_${dateStr}.pdf`;

    exportToPDF({
      title: 'LAPORAN REKAP TRANSAKSI Kopontren',
      subtitle: `Rekapitulasi penjualan paket komunikasi Kopontren warga binaan`,
      filename,
      headers,
      rows,
      orientation: 'landscape',
      metadata: {
        'Lokasi Cabang': branchName,
        'Petugas / Operator': `${userName || 'Operator Kopontren'} (${roleLabel || 'Operator Kopontren'})`,
        'Periode Laporan': getPeriodeLabel(periode, tanggal),
        'Filter Metode': metodeFilter === 'Semua' ? 'Semua Metode' : metodeFilter,
        ...(pencarian ? { 'Kata Kunci Pencarian': pencarian } : {}),
        'Tanggal Cetak': new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
      },
      summaryMetrics,
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
      {/* Header Tabel & Filter Bar */}
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div>
            <h3 className="text-base font-bold text-slate-800">
              Riwayat Transaksi
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Jika ada kesalahan input setelah transaksi tercatat, hubungi Admin Cabang.
            </p>
          </div>
          <div className="text-xs font-semibold text-slate-500">
            Total: <span className="text-[#0D7A73] font-bold">{transaksiList.length}</span> transaksi
          </div>
        </div>

        {/* Input Pencarian, Filter Metode & Tombol Ekspor PDF */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Kolom Pencarian */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={pencarian}
              onChange={(e) => onPencarianChange(e.target.value)}
              placeholder="Cari ID transaksi, voucher, nama, NIS Santri..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0D7A73] focus:ring-1 focus:ring-[#0D7A73]/20"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
            {/* Filter Metode Pill */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
              {['Semua', 'Tunai'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onMetodeFilterChange(m)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    metodeFilter === m
                      ? 'bg-[#0D7A73] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Tombol Ekspor PDF (Gaya seragam dengan halaman Admin) */}
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={!transaksiList || transaksiList.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
              title="Ekspor Laporan Transaksi ke PDF"
            >
              <Download className="w-3.5 h-3.5 text-[#0D7A73]" />
              <span>Ekspor PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Area Isi Tabel */}
      {isLoading ? (
        <div className="p-12 text-center text-slate-400">
          <div className="animate-spin w-6 h-6 border-2 border-[#0D7A73] border-t-transparent rounded-full mx-auto mb-2" />
          <p className="text-xs font-medium">Memuat riwayat transaksi...</p>
        </div>
      ) : transaksiList.length === 0 ? (
        <div className="p-8">
          <EmptyState
            title="Belum Ada Transaksi"
            description="Tidak ditemukan riwayat transaksi pada periode dan kriteria pencarian ini."
            icon={FileSpreadsheet}
          />
        </div>
      ) : (
        <div className="overflow-x-auto w-full scrollbar-thin scrollbar-thumb-slate-200">
          <table className="w-full min-w-[760px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-3.5 sm:px-4">ID Transaksi</th>
                <th className="py-3.5 px-3 sm:px-3.5">Waktu</th>
                <th className="py-3.5 px-3 sm:px-3.5">Nama Pelanggan</th>
                <th className="py-3.5 px-3 sm:px-3.5">NIS Santri</th>
                <th className="py-3.5 px-3 sm:px-3.5">Keterangan Paket</th>
                <th className="py-3.5 px-2.5 sm:px-3">Metode</th>
                <th className="py-3.5 px-3.5 sm:px-4 text-right">Nominal</th>
                <th className="py-3.5 px-3.5 sm:px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {validTransaksiList.map((item, idx) => (
                <tr
                  key={item?.id ? `${item.id}-${idx}` : idx}
                  onClick={() => item?.id && handleRowClick(item.id)}
                  className="hover:bg-teal-50/40 cursor-pointer transition-colors group"
                >
                  <td className="py-3 px-3.5 sm:px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                    <div>{item?.id || '-'}</div>
                    <span className="text-[10px] text-slate-400 font-mono block">
                      {maskVoucher(item?.kodeVoucher)}
                    </span>
                  </td>
                  <td className="py-3 px-3 sm:px-3.5 text-slate-500 whitespace-nowrap">
                    <div className="font-semibold text-slate-700">{formatTanggal(item?.waktu, false)}</div>
                    <div className="text-[10px] text-slate-400">
                      {item?.waktu ? new Date(item.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB' : '-'}
                    </div>
                  </td>
                  <td className="py-3 px-3 sm:px-3.5 font-bold text-slate-800 max-w-[150px]">
                    <span className="truncate block" title={item?.napi?.nama}>
                      {item?.napi?.nama || '-'}
                    </span>
                  </td>
                  <td className="py-3 px-3 sm:px-3.5 whitespace-nowrap">
                    <span className="font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200/60 text-[11px] font-semibold">
                      {item?.napi?.id || '-'}
                    </span>
                  </td>
                  <td className="py-3 px-3 sm:px-3.5 font-medium text-slate-700 max-w-[160px]">
                    <span className="truncate block" title={item?.paket?.nama}>
                      {item?.paket?.nama || '-'}
                    </span>
                  </td>
                  <td className="py-3 px-2.5 sm:px-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-md font-bold text-[10px] sm:text-[11px] border ${getMetodeBadge(
                        item?.metode
                      )}`}
                    >
                      {item?.metode || 'Tunai'}
                    </span>
                  </td>
                  <td className="py-3 px-3.5 sm:px-4 font-extrabold text-[#0D7A73] text-right whitespace-nowrap text-xs sm:text-sm">
                    {formatRupiah(item?.paket?.harga || item?.paket?.total || 0)}
                  </td>
                  <td className="py-3 px-3.5 sm:px-4 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/kopontren/struk/${item.id}`)}
                        title="Lihat Struk Pembayaran"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#0D7A73] hover:bg-teal-50 border border-slate-200 hover:border-teal-200 transition cursor-pointer shadow-2xs shrink-0"
                      >
                        <Receipt className="w-3.5 h-3.5 text-slate-500" />
                        <span>Struk</span>
                      </button>
                      {item.kodeVoucher ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/kopontren/voucher/${item.id}`)}
                          title="Lihat Kode Voucher KBU"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#0D7A73] bg-teal-50 hover:bg-teal-100 border border-teal-200 transition cursor-pointer shadow-2xs shrink-0"
                        >
                          <Ticket className="w-3.5 h-3.5 text-[#0D7A73]" />
                          <span>Voucher</span>
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {/* Baris Total di Bawah Tabel */}
            <tfoot>
              <tr className="bg-slate-50 font-bold border-t border-slate-200 text-slate-800">
                <td
                  colSpan={6}
                  className="py-3.5 px-4 text-right uppercase tracking-wider text-[11px] text-slate-500"
                >
                  Total Nominal ({transaksiList.length} Transaksi)
                </td>
                <td className="py-3.5 px-4 text-right text-[#0D7A73] font-black text-xs sm:text-sm whitespace-nowrap">
                  {formatRupiah(totalNominal)}
                </td>
                <td className="py-3.5 px-4"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}


