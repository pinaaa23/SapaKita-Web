import { apiFetch, logout, IS_BACKEND_CONNECTED } from './api';

// Endpoint path disimpan dalam konstanta di atas file agar mudah diganti
export const BRANCHES_ENDPOINT = '/api/branches';
export const BRANCH_DETAIL_ENDPOINT = (id) => `/api/branches/${id}`;

// =============================================================================
// FALLBACK LOKAL (localStorage) — dipakai selama backend SapaKita belum tersedia.
// Hanya aktif saat backend offline/diputus (network error / status 0).
// =============================================================================
export const PONDOK_STORAGE_KEY = 'sapakita_pondok_v1';
const YAYASAN_STORAGE_KEY = 'sapakita_yayasan_v1';

const isOfflineError = (err) => Boolean(err?.isNetworkError || err?.status === 0);

export const readLocalBranches = () => {
  try {
    const raw = localStorage.getItem(PONDOK_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('[BranchService] Gagal membaca data pondok lokal:', e);
    return [];
  }
};

const writeLocalBranches = (list) => {
  localStorage.setItem(PONDOK_STORAGE_KEY, JSON.stringify(list));
};

const readLocalYayasansRaw = () => {
  try {
    const raw = localStorage.getItem(YAYASAN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const hashLocalPassword = async (password) => {
  if (globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(String(password));
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    return `sha256:${hex}`;
  }
  return `plain:${password}`;
};

const syncBranchToLocalYayasan = (branchRecord, removeOnly = false) => {
  try {
    const yayasans = readLocalYayasansRaw();
    if (!Array.isArray(yayasans) || yayasans.length === 0) return;

    const targetKanwilId = !removeOnly ? (branchRecord.kanwilId || branchRecord.YayasanId || null) : null;
    const uptSummary = {
      id: branchRecord.id,
      name: branchRecord.name,
      city: branchRecord.location || branchRecord.city || '-',
      province: branchRecord.province || '-',
      address: branchRecord.address || '-',
      phone: branchRecord.phone || '-',
      status: branchRecord.status || 'Aktif',
      capacity: Number(branchRecord.capacity) || 500,
      inmateCount: Number(branchRecord.inmateCount) || 0,
      headName: branchRecord.headName || 'Belum Ditentukan',
      headEmail: branchRecord.headEmail || branchRecord.adminEmail || '-',
      headPhone: branchRecord.headPhone || branchRecord.phone || '-',
    };

    const updatedYayasans = yayasans.map((y) => {
      const currentUpts = Array.isArray(y.assignedUpts) ? y.assignedUpts : [];
      const filteredUpts = currentUpts.filter((u) => String(u.id) !== String(branchRecord.id));
      if (targetKanwilId && String(y.id) === String(targetKanwilId)) {
        return { ...y, assignedUpts: [...filteredUpts, uptSummary], updatedAt: new Date().toISOString() };
      }
      return filteredUpts.length !== currentUpts.length ? { ...y, assignedUpts: filteredUpts } : y;
    });

    localStorage.setItem(YAYASAN_STORAGE_KEY, JSON.stringify(updatedYayasans));
  } catch (e) {
    console.warn('[BranchService] Gagal sinkronisasi pondok ke Yayasan lokal:', e);
  }
};

const enrichLocalBranchWithYayasan = (item) => {
  if (!item) return item;
  const targetId = item.kanwilId || item.YayasanId;
  if (!targetId) return item;
  const y = readLocalYayasansRaw().find((k) => String(k.id) === String(targetId));
  if (!y) return item;
  return {
    ...item,
    kanwilId: y.id,
    kanwilName: y.name,
    YayasanId: y.id,
    YayasanName: y.name,
    kanwil: { id: y.id, name: y.name },
    Yayasan: { id: y.id, name: y.name },
  };
};

/**
 * Login fallback untuk akun Pimpinan Pondok yang dibuat saat backend belum tersedia.
 * Mengembalikan null jika email tidak terdaftar di data pondok lokal.
 */
export const authenticateLocalPondok = async (identifier, password) => {
  const email = String(identifier || '').trim().toLowerCase();
  const item = readLocalBranches().find(
    (b) => (b.headEmail || b.adminEmail || '').toLowerCase() === email
  );
  if (!item) return null;

  if (!item.passwordHash) {
    const err = new Error('Akun Pimpinan Pondok ini belum memiliki password lokal. Edit pondok atau hubungi Superadmin.');
    err.status = 403;
    throw err;
  }
  if ((await hashLocalPassword(password)) !== item.passwordHash) {
    const err = new Error('Email atau password salah');
    err.status = 401;
    throw err;
  }
  const s = String(item.status || 'Aktif').toLowerCase();
  if (s === 'nonaktif' || s === 'inactive') {
    const err = new Error('Pondok Pesantren sedang dinonaktifkan. Hubungi Superadmin.');
    err.status = 403;
    throw err;
  }

  return {
    token: `mock-jwt-token-pondok-${item.id}-${Date.now()}`,
    user: {
      id: `local-pimpinan-${item.id}`,
      name: item.headName || `Pimpinan ${item.name}`,
      email: item.headEmail || item.adminEmail,
      phone: item.headPhone || item.phone || null,
      role: 'kepala_upt',
      branchId: item.id,
      branchName: item.name,
      branch: { id: item.id, name: item.name, location: item.location },
    },
  };
};

/**
 * Mapper fleksibel untuk menstandarisasi data cabang dari respons backend atau mock
 */
export const mapBranchItem = (item) => {
  if (!item) return null;

  const rawStatus = (item.status || 'ACTIVE').toUpperCase();
  const isActive = item.isActive !== undefined 
    ? Boolean(item.isActive) 
    : (rawStatus === 'ACTIVE' || rawStatus === 'AKTIF');

  const kanwilObj = item.kanwil || item.Yayasan || null;
  const kanwilName = kanwilObj?.name || item.kanwilName || item.YayasanName || item.assignedToKanwilName || null;
  const kanwilId = item.kanwilId || item.YayasanId || kanwilObj?.id || null;

  return {
    id: item.id || item._id || item.branchId,
    code: item.code || null,
    name: item.name || item.branchName || 'Pondok Baru',
    location: item.location || item.city || item.address || 'Indonesia',
    province: item.province || null,
    address: item.address || item.location || '-',
    phone: item.phone || item.telephone || item.contact || '-',
    capacity: typeof item.capacity === 'number' ? item.capacity : (Number(item.capacity) || 500),
    inmateCount: typeof item.inmateCount === 'number' ? item.inmateCount : (Number(item.inmatesCount ?? item.inmates ?? item.stats?.totalInmates) || 0),
    adminCount: typeof item.adminCount === 'number' ? item.adminCount : (Number(item.adminsCount ?? item.totalUsers ?? item.usersCount) || (item.headAdmin || item.headEmail ? 1 : 0)),
    adminEmail: item.adminEmail || item.headEmail || item.headAdmin?.email || item.admin?.email || item.email || null,
    headEmail: item.headEmail || item.adminEmail || item.headAdmin?.email || null,
    headName: item.headName || item.headAdmin?.name || null,
    headPhone: item.headPhone || item.headAdmin?.phone || null,
    status: isActive ? 'Active' : 'Inactive',
    isActive,
    kanwilId,
    kanwil: kanwilObj,
    kanwilName,
    YayasanId: kanwilId,
    Yayasan: kanwilObj,
    YayasanName: kanwilName,
    matchStatus: item.matchStatus || null,
    contractRatePerSecond: item.contractRatePerSecond !== undefined && item.contractRatePerSecond !== null
      ? Number(item.contractRatePerSecond)
      : null,
    contractSharePercentage: item.contractSharePercentage !== undefined && item.contractSharePercentage !== null
      ? Number(item.contractSharePercentage)
      : null,
    passcallSharePercentage: item.passcallSharePercentage !== undefined && item.passcallSharePercentage !== null
      ? Number(item.passcallSharePercentage)
      : null,
    kantinSharePercentage: item.kantinSharePercentage !== undefined && item.kantinSharePercentage !== null
      ? Number(item.kantinSharePercentage)
      : null,
    sharePondokPercent: item.sharePondokPercent !== undefined && item.sharePondokPercent !== null
      ? Number(item.sharePondokPercent)
      : (item.shareKoperasiPercent !== undefined && item.shareKoperasiPercent !== null ? Number(item.shareKoperasiPercent) : null),
    shareDeveloperPercent: item.shareDeveloperPercent !== undefined && item.shareDeveloperPercent !== null
      ? Number(item.shareDeveloperPercent)
      : (item.shareVendorPercent !== undefined && item.shareVendorPercent !== null ? Number(item.shareVendorPercent) : null),
    shareKepalaUptPercent: item.shareKepalaUptPercent !== undefined && item.shareKepalaUptPercent !== null
      ? Number(item.shareKepalaUptPercent)
      : null,
    shareKoperasiPercent: item.shareKoperasiPercent !== undefined && item.shareKoperasiPercent !== null
      ? Number(item.shareKoperasiPercent)
      : null,
    shareInkopasindoPercent: item.shareInkopasindoPercent !== undefined && item.shareInkopasindoPercent !== null
      ? Number(item.shareInkopasindoPercent)
      : null,
    shareVendorPercent: item.shareVendorPercent !== undefined && item.shareVendorPercent !== null
      ? Number(item.shareVendorPercent)
      : null,
    mismatchReason: item.mismatchReason || null,
    createdAt: item.createdAt || new Date().toISOString(),
    isMock: Boolean(item.isMock),
  };
};

/**
 * Fungsi pembentuk payload pembuatan cabang beserta akun admin cabang
 * Menyesuaikan dengan schema BE POST /api/branches (Atomic Transaction)
 */
export const buildCreateBranchPayload = (branchData, adminData) => {
  let statusVal = 'Aktif';
  if (branchData.status) {
    const s = String(branchData.status).toLowerCase();
    if (s === 'active' || s === 'aktif') statusVal = 'Aktif';
    else if (s === 'draft') statusVal = 'Draft';
    else if (s === 'inactive' || s === 'nonaktif') statusVal = 'Nonaktif';
  }

  const defaultHeadName = branchData.headName?.trim() || `Pimpinan ${branchData.name?.trim() || 'Pondok'}`;
  const emailVal = adminData?.email?.trim() || branchData.headEmail?.trim() || '';
  const passwordVal = adminData?.password || branchData.headPassword || '';
  const rawKanwilId = branchData.kanwilId || branchData.YayasanId;

  const payload = {
    name: branchData.name?.trim(),
    location: branchData.location?.trim() || '',
    address: branchData.address?.trim() || '',
    phone: branchData.phone?.trim() || '',
    capacity: parseInt(branchData.capacity, 10) || 500,
    status: statusVal,
    headName: defaultHeadName,
    headEmail: emailVal,
    headPassword: passwordVal,
    headPhone: branchData.headPhone?.trim() || branchData.phone?.trim() || '',
    admin: {
      name: defaultHeadName,
      email: emailVal,
      password: passwordVal,
    },
    ...(rawKanwilId && String(rawKanwilId).trim() ? { kanwilId: String(rawKanwilId).trim() } : {}),
    ...(branchData.contractRatePerSecond !== undefined && branchData.contractRatePerSecond !== ''
      ? { contractRatePerSecond: Number(branchData.contractRatePerSecond) }
      : {}),
    ...(branchData.sharePondokPercent !== undefined && branchData.sharePondokPercent !== ''
      ? { sharePondokPercent: Number(branchData.sharePondokPercent) }
      : {}),
    ...(branchData.shareDeveloperPercent !== undefined && branchData.shareDeveloperPercent !== ''
      ? { shareDeveloperPercent: Number(branchData.shareDeveloperPercent) }
      : {}),
    ...(branchData.shareKepalaUptPercent !== undefined ? { shareKepalaUptPercent: Number(branchData.shareKepalaUptPercent) } : {}),
    ...(branchData.shareKoperasiPercent !== undefined ? { shareKoperasiPercent: Number(branchData.shareKoperasiPercent) } : {}),
    ...(branchData.shareInkopasindoPercent !== undefined ? { shareInkopasindoPercent: Number(branchData.shareInkopasindoPercent) } : {}),
    ...(branchData.shareVendorPercent !== undefined ? { shareVendorPercent: Number(branchData.shareVendorPercent) } : {}),
  };

  return payload;
};

/**
 * Sinkronisasi jumlah narapidana / WBP untuk setiap cabang secara real-time
 */
export const syncBranchInmateCounts = async (branches) => {
  if (!Array.isArray(branches) || branches.length === 0) return branches;

  try {
    const { getInmates } = await import('./inmateService');
    const inmatesRes = await getInmates({ limit: 2000 });
    const allInmates = Array.isArray(inmatesRes?.items) ? inmatesRes.items : [];

    if (allInmates.length > 0) {
      branches.forEach(branch => {
        if (!branch) return;
        const branchInmates = allInmates.filter(inmate => {
          if (!inmate) return false;
          // Match by branchId
          if (inmate.branchId && (inmate.branchId === branch.id || inmate.branchId === branch._id)) return true;

          // Match by branchName similarity
          if (inmate.branchName && branch.name) {
            const cleanInmateBranch = inmate.branchName.toLowerCase().replace(/^(lapas|rutan|kelas|kls|i|ii|iia|iib)\s+/gi, '').trim();
            const cleanBranch = branch.name.toLowerCase().replace(/^(lapas|rutan|kelas|kls|i|ii|iia|iib)\s+/gi, '').trim();
            if (cleanInmateBranch && cleanBranch) {
              if (cleanInmateBranch === cleanBranch) return true;
              if (inmate.branchName.toLowerCase().includes(cleanBranch)) return true;
              if (branch.name.toLowerCase().includes(cleanInmateBranch)) return true;
            }
          }
          return false;
        });

        branch.inmateCount = branchInmates.length;
      });
    }
  } catch (err) {
    console.log('[BranchService] Gagal sinkronisasi inmateCount cabang:', err);
  }

  return branches;
};

/**
 * Mengambil daftar cabang
 */
export const getBranches = async ({ search = '', page = 1, limit = 20 } = {}) => {
  const params = new URLSearchParams();
  if (search && search.trim()) params.append('search', search.trim());
  if (page) params.append('page', page.toString());
  if (limit) params.append('limit', limit.toString());

  const queryString = params.toString();
  const url = queryString ? `${BRANCHES_ENDPOINT}?${queryString}` : BRANCHES_ENDPOINT;

  try {
    const res = await apiFetch(url);

    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res?.branches)
            ? res.branches
            : [];

    let backendItems = rawList.map(mapBranchItem).filter(Boolean);
    await syncBranchInmateCounts(backendItems);

    // Sinkronisasi data UPT dari Kantor Wilayah (Kanwil) ke daftar Superadmin
    try {
      const { getAllAvailableUptsForSuperadmin } = await import('./kanwilService');
      const kanwilUpts = await getAllAvailableUptsForSuperadmin();
      if (Array.isArray(kanwilUpts) && kanwilUpts.length > 0) {
        const existingIds = new Set(backendItems.map((b) => String(b.id)));
        const existingNames = new Set(backendItems.map((b) => (b.name || '').toLowerCase().trim()));

        const supplemental = kanwilUpts
          .filter((u) => !existingIds.has(String(u.id)) && !existingNames.has((u.name || '').toLowerCase().trim()))
          .map((u) => ({
            id: u.id,
            name: u.name,
            location: u.city || u.location || 'Indonesia',
            address: u.address || '-',
            phone: u.phone || '-',
            capacity: Number(u.capacity) || 1000,
            inmateCount: Number(u.inmateCount) || 0,
            adminCount: 1,
            adminEmail: null,
            headName: `Kepala ${u.name}`,
            status: u.status === 'Active' || u.status === 'Aktif' ? 'Active' : 'Inactive',
            isActive: u.status === 'Active' || u.status === 'Aktif',
            createdAt: new Date().toISOString(),
            isMock: true,
          }));

        if (supplemental.length > 0) {
          backendItems = [...backendItems, ...supplemental];
        }
      }
    } catch (kanwilErr) {
      console.warn('[BranchService] Gagal sinkronisasi data kanwil:', kanwilErr);
    }

    if (search && search.trim()) {
      const s = search.toLowerCase();
      backendItems = backendItems.filter(
        (b) => (b.name && b.name.toLowerCase().includes(s)) || (b.location && b.location.toLowerCase().includes(s))
      );
    }

    const backendTotal = backendItems.length;
    const backendTotalPages = Math.max(1, Math.ceil(backendTotal / limit));
    const start = (Number(page) - 1) * Number(limit);
    const paginatedItems = backendItems.slice(start, start + Number(limit));

    return {
      items: paginatedItems,
      total: backendTotal,
      page: Number(page),
      limit: Number(limit),
      totalPages: backendTotalPages,
    };
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (IS_BACKEND_CONNECTED) throw error;
    console.log('[BranchService] Backend belum terhubung, memakai data Pondok Pesantren lokal:', error?.message || error);
    try {
      let filtered = readLocalBranches()
        .map(enrichLocalBranchWithYayasan)
        .map(mapBranchItem)
        .filter(Boolean);

      if (search && search.trim()) {
        const s = search.toLowerCase();
        filtered = filtered.filter(
          (b) =>
            (b.name && b.name.toLowerCase().includes(s)) ||
            (b.location && b.location.toLowerCase().includes(s)) ||
            (b.YayasanName && b.YayasanName.toLowerCase().includes(s))
        );
      }

      const total = filtered.length;
      const start = (Number(page) - 1) * Number(limit);
      const items = filtered.slice(start, start + Number(limit));

      return {
        items,
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    } catch (fallbackErr) {
      return {
        items: [],
        total: 0,
        page: Number(page),
        limit: Number(limit),
        totalPages: 1,
      };
    }
  }
};

/**
 * Mengambil detail data cabang berdasarkan ID
 */
export const getBranchById = async (id) => {
  if (!id) return null;

  const endpoint = BRANCH_DETAIL_ENDPOINT(id);
  try {
    const res = await apiFetch(endpoint);
    const branch = mapBranchItem(res?.data || res);
    if (branch) {
      await syncBranchInmateCounts([branch]);
    }
    return branch;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const found = readLocalBranches().find((b) => String(b.id) === String(id));
      if (found) {
        return mapBranchItem(enrichLocalBranchWithYayasan(found));
      }
      const notFoundErr = new Error('Pondok Pesantren tidak ditemukan.');
      notFoundErr.status = 404;
      throw notFoundErr;
    }
    console.log(`[BranchService] Gagal memuat detail cabang (${id}):`, error?.message || error);
    throw error;
  }
};

/**
 * Menambahkan cabang baru
 */
export const createBranch = async (data) => {
  try {
    const res = await apiFetch(BRANCHES_ENDPOINT, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalBranches();
      const name = (data.name || '').trim();
      const email = (data.headEmail || data.admin?.email || '').trim().toLowerCase();

      const dupName = list.find((b) => (b.name || '').toLowerCase() === name.toLowerCase());
      if (dupName) {
        const err = new Error(`Pondok Pesantren "${name}" sudah terdaftar.`);
        err.status = 400;
        throw err;
      }

      const dupEmail = email && list.find((b) => (b.headEmail || b.adminEmail || '').toLowerCase() === email);
      if (dupEmail) {
        const err = new Error(`Email ${email} sudah dipakai oleh ${dupEmail.name}.`);
        err.status = 400;
        throw err;
      }

      const rawPassword = data.headPassword || data.admin?.password || '';
      const passwordHash = rawPassword ? await hashLocalPassword(rawPassword) : null;
      const now = new Date().toISOString();
      const kanwilId = data.kanwilId || data.YayasanId || null;

      const saved = enrichLocalBranchWithYayasan({
        id: `local-pondok-${Date.now()}`,
        code: `PP-${(list.length + 1).toString().padStart(3, '0')}`,
        name,
        location: (data.location || data.city || '').trim(),
        province: data.province || null,
        address: (data.address || '').trim(),
        phone: (data.phone || '').trim(),
        capacity: Number(data.capacity) || 500,
        inmateCount: 0,
        adminCount: 1,
        status: data.status || 'Aktif',
        headName: (data.headName || data.admin?.name || `Pimpinan ${name}`).trim(),
        headEmail: email,
        adminEmail: email,
        headPhone: (data.headPhone || data.phone || '').trim(),
        passwordHash,
        kanwilId,
        YayasanId: kanwilId,
        contractRatePerSecond: data.contractRatePerSecond !== undefined ? Number(data.contractRatePerSecond) : 15,
        sharePondokPercent: data.sharePondokPercent !== undefined ? Number(data.sharePondokPercent) : (data.shareKoperasiPercent !== undefined ? Number(data.shareKoperasiPercent) : 50),
        shareDeveloperPercent: data.shareDeveloperPercent !== undefined ? Number(data.shareDeveloperPercent) : (data.shareVendorPercent !== undefined ? Number(data.shareVendorPercent) : 50),
        shareKoperasiPercent: data.shareKoperasiPercent !== undefined ? Number(data.shareKoperasiPercent) : 50,
        shareVendorPercent: data.shareVendorPercent !== undefined ? Number(data.shareVendorPercent) : 50,
        shareKepalaUptPercent: 0,
        shareInkopasindoPercent: 0,
        createdAt: now,
        updatedAt: now,
      });

      list.push(saved);
      writeLocalBranches(list);
      syncBranchToLocalYayasan(saved);

      const view = mapBranchItem(saved);
      return { data: view, id: view.id, branch: view };
    }
    console.log('[BranchService] Gagal tambah cabang:', error?.message || error);
    throw error;
  }
};

/**
 * Mengubah data cabang
 */
export const updateBranch = async (id, data) => {
  if (!id) throw new Error('ID Cabang diperlukan');

  const payload = {};
  if (data.name !== undefined) payload.name = String(data.name).trim();
  if (data.location !== undefined) payload.location = String(data.location).trim();
  if (data.address !== undefined) payload.address = String(data.address).trim();
  if (data.phone !== undefined) {
    const rawPhone = String(data.phone).trim();
    payload.phone = rawPhone === '-' ? '' : rawPhone;
  }
  if (data.capacity !== undefined) {
    payload.capacity = Math.max(0, parseInt(data.capacity, 10) || 0);
  }
  if (data.status !== undefined) {
    const s = String(data.status).toLowerCase();
    if (s === 'active' || s === 'aktif') payload.status = 'Aktif';
    else if (s === 'draft') payload.status = 'Draft';
    else if (s === 'inactive' || s === 'nonaktif') payload.status = 'Nonaktif';
    else payload.status = data.status;
  }
  if (data.contractRatePerSecond !== undefined) {
    payload.contractRatePerSecond = Number(data.contractRatePerSecond);
  }
  if (data.sharePondokPercent !== undefined) {
    payload.sharePondokPercent = Number(data.sharePondokPercent);
  }
  if (data.shareDeveloperPercent !== undefined) {
    payload.shareDeveloperPercent = Number(data.shareDeveloperPercent);
  }
  if (data.shareKepalaUptPercent !== undefined) {
    payload.shareKepalaUptPercent = Number(data.shareKepalaUptPercent);
  }
  if (data.shareKoperasiPercent !== undefined) {
    payload.shareKoperasiPercent = Number(data.shareKoperasiPercent);
  }
  if (data.shareInkopasindoPercent !== undefined) {
    payload.shareInkopasindoPercent = Number(data.shareInkopasindoPercent);
  }
  if (data.shareVendorPercent !== undefined) {
    payload.shareVendorPercent = Number(data.shareVendorPercent);
  }
  if (data.kanwilId !== undefined) {
    payload.kanwilId = data.kanwilId;
  }
  if (data.headName !== undefined) {
    payload.headName = String(data.headName).trim();
  }
  if (data.headEmail !== undefined && String(data.headEmail).trim()) {
    const cleanEmail = String(data.headEmail).trim().toLowerCase();
    payload.headEmail = cleanEmail;
    payload.adminEmail = cleanEmail;
  }

  const endpoint = BRANCH_DETAIL_ENDPOINT(id);
  try {
    const res = await apiFetch(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalBranches();
      const idx = list.findIndex((b) => String(b.id) === String(id));
      if (idx < 0) {
        const err = new Error('Data Pondok Pesantren tidak ditemukan.');
        err.status = 404;
        throw err;
      }

      if (payload.name) {
        const dup = list.find((b) => String(b.id) !== String(id) && (b.name || '').toLowerCase() === payload.name.toLowerCase());
        if (dup) {
          const err = new Error(`Pondok Pesantren "${payload.name}" sudah terdaftar.`);
          err.status = 400;
          throw err;
        }
      }

      if (payload.headEmail) {
        const dupEmail = list.find((b) => String(b.id) !== String(id) && (b.headEmail || b.adminEmail || '').toLowerCase() === payload.headEmail);
        if (dupEmail) {
          const err = new Error(`Email ${payload.headEmail} sudah dipakai oleh ${dupEmail.name}.`);
          err.status = 400;
          throw err;
        }
      }

      const updated = enrichLocalBranchWithYayasan({
        ...list[idx],
        ...payload,
        updatedAt: new Date().toISOString(),
      });
      list[idx] = updated;
      writeLocalBranches(list);
      syncBranchToLocalYayasan(updated);
      return { data: mapBranchItem(updated) };
    }
    console.log(`[BranchService] Gagal ubah cabang (${id}):`, error?.message || error);
    throw error;
  }
};

/**
 * Mengubah status aktif/nonaktif cabang
 * Endpoint: PATCH /api/branches/:id/status
 * Payload: { status: 'Aktif' | 'Nonaktif' | 'Draft' }
 */
export const updateBranchStatus = async (id, statusOrIsActive) => {
  if (!id) throw new Error('ID Cabang diperlukan');

  let statusPayload = 'Aktif';
  if (typeof statusOrIsActive === 'boolean') {
    statusPayload = statusOrIsActive ? 'Aktif' : 'Nonaktif';
  } else if (typeof statusOrIsActive === 'string') {
    const s = statusOrIsActive.toLowerCase();
    if (s === 'aktif' || s === 'active') statusPayload = 'Aktif';
    else if (s === 'draft') statusPayload = 'Draft';
    else statusPayload = 'Nonaktif';
  }

  const endpoint = `/api/branches/${id}/status`;
  try {
    const res = await apiFetch(endpoint, {
      method: 'PATCH',
      body: JSON.stringify({ status: statusPayload }),
    });
    return res;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalBranches();
      const idx = list.findIndex((b) => String(b.id) === String(id));
      if (idx < 0) {
        const err = new Error('Data Pondok Pesantren tidak ditemukan.');
        err.status = 404;
        throw err;
      }
      const updated = {
        ...list[idx],
        status: statusPayload,
        updatedAt: new Date().toISOString(),
      };
      list[idx] = updated;
      writeLocalBranches(list);
      syncBranchToLocalYayasan(updated);
      return { data: mapBranchItem(updated) };
    }
    console.log(`[BranchService] Gagal ubah status cabang (${id}):`, error?.message || error);
    throw error;
  }
};

/**
 * Menghapus data UPT / Cabang
 */
export const deleteBranch = async (id) => {
  if (!id) throw new Error('ID Cabang diperlukan');

  const endpoint = BRANCH_DETAIL_ENDPOINT(id);
  try {
    const res = await apiFetch(endpoint, {
      method: 'DELETE',
    });
    return res;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalBranches();
      const target = list.find((b) => String(b.id) === String(id));
      if (!target) {
        const err = new Error('Data Pondok Pesantren tidak ditemukan.');
        err.status = 404;
        throw err;
      }
      writeLocalBranches(list.filter((b) => String(b.id) !== String(id)));
      syncBranchToLocalYayasan(target, true);
      return { success: true };
    }
    console.log(`[BranchService] Gagal menghapus cabang (${id}):`, error?.message || error);
    throw error;
  }
};

export default {
  BRANCHES_ENDPOINT,
  BRANCH_DETAIL_ENDPOINT,
  mapBranchItem,
  buildCreateBranchPayload,
  authenticateLocalPondok,
  getBranches,
  getBranchById,
  createBranch,
  updateBranch,
  updateBranchStatus,
  deleteBranch,
};


