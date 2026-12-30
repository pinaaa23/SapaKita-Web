import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Check,
  Ban,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Upload,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building2,
  Wallet,
  Receipt,
  Smartphone,
  Eye,
  FileText
} from 'lucide-react';
import { formatRupiah } from '../../services/financeService';
import { API_BASE_URL, getAuthToken } from '../../services/api';
import { getTopupProofStreamUrl } from '../../services/canteenTopupService';


const resolveModalProofUrl = (item) => {
  if (!item) return null;
  const token = getAuthToken();
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : '';
  const cleanBase = (API_BASE_URL || '').replace(/\/+$/, '');

  let rawUrl = item.proofStreamUrl || item.proofUrl || item.proof?.proofStreamUrl || item.proof?.proofImage;
  if (!rawUrl || rawUrl === 'virtual-proof') return null;

  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }

  if (item.id && !item.isFinanceBilling && !String(item.id).startsWith('TOPUP-') && !String(item.id).startsWith('BILL-') && !String(item.id).startsWith('INV-')) {
    return `${cleanBase}/api/canteen/topups/${encodeURIComponent(item.id)}/proof${tokenQuery}`;
  }

  if (item.id && (item.isFinanceBilling || String(rawUrl).includes('/billings/'))) {
    const billUrl = `${cleanBase}/api/finance/billings/${encodeURIComponent(item.id)}/proof`;
    return token ? `${billUrl}${tokenQuery}` : billUrl;
  }

  let fullUrl = rawUrl.startsWith('http') ? rawUrl : `${cleanBase}/${rawUrl.replace(/^\/+/, '')}`;
  if (token && !fullUrl.includes('token=')) {
    fullUrl = `${fullUrl}${fullUrl.includes('?') ? '&' : '?'}${tokenQuery.replace('?', '')}`;
  }
  return fullUrl;
};

export default function TransferProofModal({
  isOpen,
  onClose,
  item,
  onApprove,
  onReject,
canApprove = true,
  readOnly = false,
}) {
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [imageError, setImageError] = useState(false);
  const displayProofUrl = resolveModalProofUrl(item);

  useEffect(() => {
    setImageError(false);
  }, [item?.id, item?.proofUrl, item?.proofStreamUrl]);

  if (!isOpen || !item) return null;

  const gross = item.grossAmount || item.totalBayar || item.nominal || 0;
  const depositAmount = item.depositAmountToFinance ?? Math.round(gross * 0.55);
  const canteenKeep = item.canteenKeepAmount ?? Math.round(gross * 0.45);

  const handleDownloadProof = () => window.open(displayProofUrl, '_blank');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-6 flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E6F4F1] text-[#0D7A73] border border-teal-100 flex items-center justify-center shadow-2xs">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-slate-800">
                  Foto Bukti Transfer Pembayaran Kopontren
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                  {item.status === 'PAID' ? 'Lunas (Disetujui)' : 'Menunggu Konfirmasi ACC'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {item.canteenName} • {item.branchName} ({item.kanwilName})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadProof}
              disabled={!displayProofUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Unduh Berkas Gambar Bukti Transfer"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span className="hidden sm:inline">Unduh Gambar</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Main Content: Split 2 Kolom (Kiri: Preview Foto Bukti Transfer, Kanan: Rincian Nominal Setoran Kasir) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-hidden">
          {/* Kolom Kiri: Foto / Preview Struk Bukti Transfer (7 Kolom) */}
          <div className="lg:col-span-7 bg-slate-900/95 p-5 flex flex-col items-center justify-between overflow-y-auto relative min-h-[460px]">
            {/* Toolbar Zoom & Rotate */}
            <div className="w-full flex items-center justify-between z-10 pb-3 text-white text-xs border-b border-white/10">
              <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>Screenshot Tangkapan Layar m-Banking Kopontren</span>
              </span>

              <div className="flex items-center gap-1 bg-white/10 px-2 py-1 rounded-xl backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.max(0.7, z - 0.15))}
                  className="p-1 rounded hover:bg-white/20 text-slate-200 cursor-pointer"
                  title="Perkecil"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono font-bold w-10 text-center">
                  {Math.round(zoomLevel * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.min(1.8, z + 0.15))}
                  className="p-1 rounded hover:bg-white/20 text-slate-200 cursor-pointer"
                  title="Perbesar"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="p-1 rounded hover:bg-white/20 text-slate-200 ml-1 cursor-pointer"
                  title="Putar 90 Derajat"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Area Gambar Struk Transfer yang Diupload Kantin */}
            <div className="w-full flex-1 flex items-center justify-center p-3 overflow-hidden">
              <div
                style={{
                  transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
                  transition: 'transform 0.15s ease-out',
                }}
                className="w-full max-w-[340px] shadow-2xl rounded-3xl overflow-hidden bg-white text-slate-900 border border-slate-700 select-none"
              >
                {displayProofUrl && !imageError ? (
                  <div className="bg-slate-950 p-2 text-center">
                    <img
                      src={displayProofUrl}
                      alt={`Bukti Transfer dari ${item.canteenName}`}
                      className="w-full max-h-[440px] object-contain rounded-2xl mx-auto shadow-md"
                      crossOrigin="anonymous"
                      onError={() => {
                        setImageError(true);
                      }}
                    />
                    <div className="pt-2 text-[10px] text-slate-400 font-mono">
                      Foto Asli Dikirim Petugas {item.canteenName}
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Foto bukti transfer tidak tersedia. Jangan setujui setoran ini sebelum bukti aslinya diperiksa.
                  </div>
                )}
              </div>
            </div>

            {/* Informasi Berkas Pengirim dari Kopontren (Hanya Hak Baca / Read-Only) */}
            <div className="w-full pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-2 text-slate-300 text-[11px]">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Berkas asli diunggah oleh <strong>{item.canteenName}</strong> melalui Portal Kopontren
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono bg-white/10 px-2 py-0.5 rounded-md">
                Format: Tangkapan Layar Resi • Terverifikasi Enkripsi
              </span>
            </div>
          </div>

          {/* Kolom Kanan: Rincian Pembayaran Kasir & Aksi Verifikasi Finance (5 Kolom) */}
          <div className="lg:col-span-5 p-5 md:p-6 bg-white flex flex-col justify-between overflow-y-auto space-y-5">
            <div className="space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Data Rekonsiliasi Kasir
                </span>
                <h4 className="text-base font-extrabold text-slate-800 mt-0.5">
                  Setoran Kewajiban Bagi Hasil
                </h4>
              </div>

              {/* Rincian Kas yang Dipegang Kopontren */}
              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Cash Dipegang Kopontren (100%):</span>
                    <span className="font-extrabold text-slate-800">{formatRupiah(item.grossAmount)}</span>
                  </div>
                  <div className="flex justify-between text-sky-800">
                    <span>Hak Internal Pondok (Dikelola Kopontren):</span>
                    <span className="font-bold">-{formatRupiah(canteenKeep)}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                    <span className="font-bold text-slate-800">Disetor ke Platform:</span>
                    <span className="font-black text-emerald-700 text-sm">
                      {formatRupiah(depositAmount)}
                    </span>
                  </div>
                </div>

                {/* Status Rekening Tujuan */}
                <div className="p-3 rounded-2xl bg-teal-50/70 border border-teal-100 space-y-1.5 text-[11px]">
                  <div className="flex items-center gap-1.5 font-bold text-teal-800">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Rekening Penampung Finance SapaKita</span>
                  </div>
                  <p className="text-slate-600">
                    {item.proof?.targetBank || item.paymentProof?.targetBank || item.bankTarget || '-'} No. <strong>{item.proof?.targetAccount || item.paymentProof?.targetAccount || '-'}</strong>
                  </p>
                </div>

                {/* Detail 2 Pihak yang Akan Dibagikan Saat di-ACC */}
                <div className="space-y-1 pt-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Distribusi Bagi Hasil Pasca ACC:
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-teal-50 p-2.5 rounded-xl text-teal-900 border border-teal-100">
                      <span className="block text-[10px] text-teal-700 font-semibold">Platform SapaKita</span>
                      <span className="font-bold text-xs">{formatRupiah(item.shares?.platform?.amount ?? item.shares?.vendor?.amount ?? depositAmount)}</span>
                    </div>
                    <div className="bg-amber-50 p-2.5 rounded-xl text-amber-900 border border-amber-100">
                      <span className="block text-[10px] text-amber-700 font-semibold">Pesantren / Kopontren</span>
                      <span className="font-bold text-xs">{formatRupiah(item.shares?.pesantren?.amount ?? item.shares?.koperasi?.amount ?? canteenKeep)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Input Alasan jika ingin Menolak */}
              {!readOnly && isRejecting && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl space-y-2 text-xs">
                  <label className="block font-bold text-rose-900">Alasan Penolakan Bukti Transfer:</label>
                  <textarea
                    rows="2"
                    placeholder="Contoh: Nominal transfer kurang, bukti terpotong..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="w-full p-2 bg-white border border-rose-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    required
                  ></textarea>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsRejecting(false)}
                      className="px-3 py-1 rounded-lg text-slate-600 hover:bg-rose-100 text-xs font-semibold"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!rejectReason.trim()) {
                          alert('Alasan penolakan wajib diisi');
                          return;
                        }
                        onReject(item, rejectReason);
                        setIsRejecting(false);
                      }}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold shadow-xs hover:bg-rose-700"
                    >
                      Kirim Penolakan
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Tombol Eksekusi ACC / Tolak di Modal */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
{item.status !== 'PAID' && !isRejecting && (
                canApprove && !readOnly ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsRejecting(true)}
                      className="px-4 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      <span>Tolak Setoran</span>
                    </button>


                    <button
                      type="button"
                      onClick={() => onApprove(item)}
                      className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Setujui (ACC)</span>
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center gap-2 text-xs font-bold text-amber-800">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Mode Pantau: Menunggu verifikasi &amp; persetujuan Superadmin</span>
                  </div>
                )
              )}
              {readOnly && item.status !== 'PAID' && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 font-medium">
                  Pratinjau Bukti Transfer (Read-Only) &bull; Verifikasi dan persetujuan setoran dikelola oleh Superadmin.
                </div>
              )}

              {item.status === 'PAID' && (
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>Setoran ini telah berstatus Lunas dan diverifikasi oleh Finance.</span>
                </div>
              )}

              {(item.status === 'REJECTED' || item.status === 'Ditolak' || item.rejectionReason || item.rejectReason) && item.status !== 'PAID' && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 flex items-start gap-2.5 text-xs text-rose-900">
                  <Ban className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-rose-800 block">Setoran Ini Telah Ditolak</span>
                    <p className="text-[11px] text-rose-700 mt-0.5">
                      Alasan: <span className="font-semibold">{item.rejectionReason || item.rejectReason || 'Bukti transfer tidak valid atau belum sesuai.'}</span>
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-2xl transition cursor-pointer"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
