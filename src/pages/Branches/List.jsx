import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Plus, Eye, Edit, Download, Building2, MapPin, SearchX, X, AlertCircle, Trash2, AlertTriangle, Landmark } from 'lucide-react';
import { getBranches, deleteBranch } from '../../services/branchService';
import { getAllYayasansForSuperadmin } from '../../services/yayasanService';
import { logout } from '../../services/api';
// TODO: ganti ke API BE saat endpoint tersedia
import { USE_MOCK_SUPERADMIN } from '../../services/mockStorage';
import { exportToExcel } from '../../utils/exportUtils';
import { useAuth } from '../../context/AuthContext';

const List = () => {
  const navigate = useNavigate();
  const { userName } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState({ text: '', type: '' });

  // Delete Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [branchToDelete, setBranchToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [branchesData, setBranchesData] = useState({
    items: [],
    total: 0,
    totalPages: 1,
  });
  const [YayasanList, setYayasanList] = useState([]);

  const showToast = (text, type = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage({ text: '', type: '' }), 4000);
  };

  // Debounce search 400ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 400);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Fetch data Yayasan untuk pemetaan wilayah Pondok Pesantren
  useEffect(() => {
    let isMounted = true;
    const fetchYayasans = async () => {
      try {
        const list = await getAllYayasansForSuperadmin();
        if (isMounted && Array.isArray(list)) {
          setYayasanList(list);
        }
      } catch (err) {
        console.warn('[BranchesList] Gagal memuat data Yayasan:', err);
      }
    };
    fetchYayasans();
    return () => { isMounted = false; };
  }, []);

  // Helper untuk menentukan nama Yayasan cabang
  const getResolvedYayasanName = (branch) => {
    if (!branch) return null;
    if (branch.Yayasan?.name) return branch.Yayasan.name;
    if (branch.YayasanName) return branch.YayasanName;
    if (branch.kanwil?.name) return branch.kanwil.name;
    if (branch.kanwilName) return branch.kanwilName;
    if (branch.assignedToYayasanName) return branch.assignedToYayasanName;

    const targetYayasanId = branch.YayasanId || branch.kanwilId;
    if (targetYayasanId && YayasanList.length > 0) {
      const found = YayasanList.find((k) => String(k.id) === String(targetYayasanId));
      if (found?.name) return found.name;
    }

    if (YayasanList.length > 0) {
      for (const k of YayasanList) {
        const linkedBranches = k.branches || k.assignedUpts || [];
        if (Array.isArray(linkedBranches) && linkedBranches.some((b) => String(b.id || b) === String(branch.id) || (b.name && b.name === branch.name))) {
          return k.name;
        }
      }
    }

    return null;
  };

  const loadBranches = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getBranches({ search: debouncedSearch, page, limit });
      setBranchesData(res);
    } catch (err) {
      // TODO: ganti ke API BE saat endpoint tersedia
      if (err?.status === 401 && !USE_MOCK_SUPERADMIN) {
        logout();
        navigate('/login', { replace: true });
        return;
      }
      if (err?.status === 403) {
        showToast('Anda tidak memiliki akses.', 'error');
      }
      setBranchesData({ items: [], total: 0, totalPages: 1 });
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, page, limit, navigate]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  // Filtering by status
  const filteredBranches = branchesData.items.filter(branch => {
    const matchesStatus = statusFilter === 'All' || 
                          (statusFilter === 'Active' && branch.status === 'Active') ||
                          (statusFilter === 'Inactive' && branch.status === 'Inactive');
    return matchesStatus;
  });

  const handleExport = () => {
    if (filteredBranches.length === 0) {
      showToast('Tidak ada data pondok untuk diekspor.', 'error');
      return;
    }
    const exportData = filteredBranches.map((b, idx) => ({
      'No': idx + 1,
      'ID Pondok': b.id,
      'Nama Pondok Pesantren': b.name,
      'Lokasi': b.location,
      'Yayasan': getResolvedYayasanName(b) || 'Belum Terhubung',
      'Pimpinan Pondok': b.headName || b.head?.name || b.adminUser?.name || 'Belum diatur',
      'Alamat Lengkap': b.address,
      'Nomor Telepon': b.phone,
      'Kapasitas Santri': b.capacity,
      'Jumlah Santri': b.inmateCount,
      'Jumlah Petugas': b.adminCount,
      'Status Operasional': b.status === 'Active' ? 'Aktif' : 'Nonaktif'
    }));

    const activeCount = filteredBranches.filter(b => b.status === 'Active').length;
    const totalSantri = filteredBranches.reduce((sum, b) => sum + (b.inmateCount || 0), 0);

    const filename = `Daftar_Pondok_Pesantren_Nasional_${new Date().toISOString().split('T')[0]}.xlsx`;
    const success = exportToExcel(exportData, filename, 'Pondok Pesantren', {
      title: 'LAPORAN DATA MASTER PONDOK PESANTREN',
      subtitle: 'Daftar Seluruh Pondok Pesantren Se-Indonesia',
      metadata: {
        'Tingkat': 'Pusat / Nasional',
        'Dicetak Oleh': `${userName || 'Super Administrator'} (Super Administrator)`,
        'Status Filter': statusFilter === 'All' ? 'Semua Status' : statusFilter === 'Active' ? 'Aktif' : 'Nonaktif',
        'Tanggal Ekspor': new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }),
      },
      summaryMetrics: [
        { label: 'Total Pondok Pesantren', value: `${filteredBranches.length} Pondok` },
        { label: 'Pondok Aktif', value: `${activeCount} Pondok` },
        { label: 'Total Santri', value: `${totalSantri} Santri` },
      ]
    });

    if (success !== false) {
      showToast('Berhasil mengekspor data Pondok Pesantren ke format Excel!', 'success');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toast Notification */}
      {toastMessage.text && (
        <div className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-200 ${
          toastMessage.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Control Bar: Search, Filters & Action Buttons */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          {/* Search */}
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input 
              type="text" 
              placeholder="Cari nama pondok atau lokasi..." 
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-9 pr-8 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all bg-white font-medium"
            />
            {searchInput && (
              <button 
                type="button" 
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Tabs & Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            <div className="flex items-center bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
              {['All', 'Active', 'Inactive'].map(status => (
                <button
                  type="button"
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === status 
                      ? 'bg-white text-primary shadow-sm' 
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'All' ? 'Semua' : status === 'Active' ? 'Aktif' : 'Nonaktif'}
                </button>
              ))}
            </div>

            <button 
              type="button"
              onClick={handleExport}
              className="px-3.5 py-1.5 bg-white border border-slate-200/80 text-slate-700 hover:bg-slate-50 hover:text-primary rounded-xl font-bold flex items-center gap-2 shadow-2xs transition-all text-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>

            <Link 
              to="/branches/create" 
              className="px-4 py-1.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold flex items-center gap-1.5 shadow-md transition-all text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Pondok
            </Link>
          </div>
        </div>
      </div>


      {/* Table Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse min-w-[850px]">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 text-[11px] font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4 text-left w-[28%]">Nama Pondok</th>
                <th className="py-3.5 px-4 text-left w-[18%]">Yayasan</th>
                <th className="py-3.5 px-4 text-left w-[14%]">Lokasi</th>
                <th className="py-3.5 px-4 text-left w-[17%]">Pimpinan Pondok</th>
                <th className="py-3.5 px-4 text-left w-[13%]">Santri / Kapasitas</th>
                <th className="py-3.5 px-4 text-center w-[5%]">Status</th>
                <th className="py-3.5 px-4 text-center w-[5%]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-36 mb-1" /><div className="h-3 bg-slate-100 rounded w-20" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-28" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-20" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-20 mb-1.5" /><div className="h-1.5 bg-slate-100 rounded w-24" /></td>
                    <td className="py-4 px-4 text-center"><div className="h-6 bg-slate-200 rounded-full w-14 mx-auto" /></td>
                    <td className="py-4 px-4 text-center"><div className="h-7 bg-slate-200 rounded-lg w-16 mx-auto" /></td>
                  </tr>
                ))
              ) : filteredBranches.length > 0 ? (
                filteredBranches.map((branch) => (
                  <tr key={branch.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#0D7A73] flex items-center justify-center font-bold shrink-0 border border-teal-100/80">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 text-xs truncate max-w-[200px]" title={branch.name}>{branch.name}</p>
                          <p className="text-[11px] font-mono font-medium text-slate-400 mt-0.5">{branch.code || (branch.id ? String(branch.id).slice(0, 8).toUpperCase() : '-')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      {(() => {
                        const YayasanName = getResolvedYayasanName(branch);
                        if (YayasanName) {
                          return (
                            <div className="flex items-center gap-1.5 truncate">
                              <Landmark className="w-3.5 h-3.5 text-primary shrink-0" />
                              <span className="font-semibold text-slate-800 text-xs truncate max-w-[150px]">{YayasanName}</span>
                            </div>
                          );
                        }
                        return (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-400 border border-slate-200">
                            Belum Terhubung
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate max-w-[120px]">{branch.location || '-'}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                      <p className="font-semibold text-slate-800 text-xs truncate max-w-[150px]" title={branch.headName || branch.head?.name || branch.adminUser?.name || 'Belum diatur'}>
                        {branch.headName || branch.head?.name || branch.adminUser?.name || 'Belum diatur'}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono truncate max-w-[150px] mt-0.5">
                        {branch.adminEmail || branch.headEmail || '-'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                      <div className="font-bold text-slate-800 text-xs">
                        {new Intl.NumberFormat('id-ID').format(branch.inmateCount || 0)} / {new Intl.NumberFormat('id-ID').format(branch.capacity || 0)}
                      </div>
                      <div className="w-24 bg-slate-100 h-1.5 rounded-full overflow-hidden mt-1.5">
                        <div 
                          className={`h-full rounded-full ${
                            (branch.inmateCount / (branch.capacity || 1)) > 1 
                              ? 'bg-rose-500' 
                              : (branch.inmateCount / (branch.capacity || 1)) > 0.8 
                                ? 'bg-amber-500' 
                                : 'bg-primary'
                          }`}
                          style={{ width: `${Math.min(100, branch.capacity ? (branch.inmateCount / branch.capacity) * 100 : 0)}%` }}
                        ></div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        branch.status === 'Active' 
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}>
                        {branch.status === 'Active' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button 
                          onClick={() => navigate(`/branches/${branch.id}`)}
                          className="p-1.5 text-slate-400 hover:text-primary hover:bg-primary/10 rounded-xl transition-colors cursor-pointer"
                          title="Lihat Detail Pondok"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => navigate(`/branches/${branch.id}/edit`)}
                          className="p-1.5 text-slate-400 hover:text-primary hover:bg-primary/10 rounded-xl transition-colors cursor-pointer"
                          title="Edit Data Pondok"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => {
                            setBranchToDelete(branch);
                            setIsDeleteModalOpen(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                          title="Hapus Pondok Pesantren"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="py-16 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <SearchX className="w-10 h-10 mb-2 text-slate-300" />
                      <p className="font-semibold text-slate-700 text-sm">Belum ada data pondok</p>
                      <p className="text-xs text-slate-400 mt-1">
                        {searchInput ? 'Tidak ada pondok yang sesuai dengan kata kunci pencarian.' : 'Belum ada data pondok yang terdaftar di sistem.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        
        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-500 bg-slate-50/50">
          <div className="text-center sm:text-left">Menampilkan <span className="font-bold text-slate-700">{filteredBranches.length}</span> dari {branchesData.total || filteredBranches.length} pondok terdaftar</div>
          {branchesData.totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button 
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 text-xs font-semibold"
              >
                Sebelumnya
              </button>
              <button 
                type="button"
                disabled={page >= branchesData.totalPages}
                onClick={() => setPage(p => p + 1)}
                className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 text-xs font-semibold"
              >
                Selanjutnya
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal Konfirmasi Hapus Pondok Pesantren */}
      {isDeleteModalOpen && branchToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 space-y-4 animate-in zoom-in-95 duration-150 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800">Konfirmasi Hapus Pondok Pesantren</h3>
                <p className="text-[11px] text-slate-400">Tindakan ini permanen dan tidak dapat dibatalkan</p>
              </div>
            </div>

            <div className="p-3.5 bg-rose-50/70 border border-rose-100 rounded-xl text-xs text-rose-800 space-y-1.5">
              <p className="font-bold">
                Apakah Anda yakin ingin menghapus <span className="underline">{branchToDelete.name}</span>?
              </p>
              <p className="text-[11px] text-rose-600 leading-relaxed">
                Peringatan: Seluruh data terkait pondok ini (termasuk akun Pimpinan Pondok, petugas, dan riwayat operasional pondok) akan ikut terhapus atau dinonaktifkan dari sistem.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsDeleteModalOpen(false);
                  setBranchToDelete(null);
                }}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  if (!branchToDelete) return;
                  setIsDeleting(true);
                  try {
                    await deleteBranch(branchToDelete.id);
                    showToast(`Pondok ${branchToDelete.name} berhasil dihapus dari sistem.`, 'success');
                    setIsDeleteModalOpen(false);
                    setBranchToDelete(null);
                    await loadBranches();
                  } catch (err) {
                    console.error('[BranchesList] Gagal hapus pondok:', err);
                    if (err?.status === 401) {
                      logout();
                      navigate('/login', { replace: true });
                      return;
                    }
                    showToast(err?.message || 'Gagal menghapus Pondok Pesantren.', 'error');
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Menghapus...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    Ya, Hapus Pondok
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default List;


