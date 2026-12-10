import { apiFetch, logout, getAuthUser } from './api';
import { ROLES, normalizeRole, ROLE_LABELS } from '../config/menuConfig';
import { isDummyMode } from '../dummy';

export const USERS_ENDPOINT = '/api/users';
export const USER_DETAIL_ENDPOINT = (id) => `/api/users/${id}`;
export const USER_STATUS_ENDPOINT = (id) => `/api/users/${id}/status`;
export const USER_RESET_PASSWORD_ENDPOINT = (id) => `/api/users/${id}/reset-password`;

// =============================================================================
// FALLBACK LOKAL (localStorage) — dipakai selama backend SapaKita belum tersedia.
// =============================================================================
export const PONDOK_USERS_STORAGE_KEY = 'sapakita_pondok_users_v1';

const isOfflineError = (err) => Boolean(err?.isNetworkError || err?.status === 0);

const readLocalUsers = () => {
  try {
    const raw = localStorage.getItem(PONDOK_USERS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('[UserService] Gagal membaca data pengguna lokal:', e);
    return [];
  }
};

const writeLocalUsers = (list) => {
  localStorage.setItem(PONDOK_USERS_STORAGE_KEY, JSON.stringify(list));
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

/**
 * Login fallback untuk akun Staf Pondok (Supervisor / Operator Kopontren) lokal.
 */
export const authenticateLocalStaff = async (identifier, password) => {
  const email = String(identifier || '').trim().toLowerCase();
  const item = readLocalUsers().find((u) => (u.email || '').toLowerCase() === email);
  if (!item) return null;

  if (!item.passwordHash) {
    const err = new Error('Akun ini belum memiliki password lokal.');
    err.status = 403;
    throw err;
  }
  if ((await hashLocalPassword(password)) !== item.passwordHash) {
    const err = new Error('Email atau password salah');
    err.status = 401;
    throw err;
  }
  if (item.isActive === false || String(item.status || '').toLowerCase() === 'suspended' || String(item.status || '').toLowerCase() === 'nonaktif') {
    const err = new Error('Akun staf sedang dinonaktifkan. Hubungi Pimpinan Pondok.');
    err.status = 403;
    throw err;
  }

  return {
    token: `mock-jwt-token-staff-${item.id}-${Date.now()}`,
    user: {
      id: item.id,
      name: item.name,
      email: item.email,
      phone: item.phone || null,
      role: normalizeRole(item.role || item.rawRole),
      branchId: item.branchId,
      branchName: item.branchName,
      branch: { id: item.branchId, name: item.branchName },
    },
  };
};

/**
 * Generator kata sandi acak yang aman & mudah dihafal
 */
export const generateRandomPassword = () => {
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lowers = 'abcdefghijkmnpqrstuvwxyz';
  const numbers = '23456789';
  const all = uppers + lowers + numbers;

  let pass = '';
  pass += uppers[Math.floor(Math.random() * uppers.length)];
  pass += lowers[Math.floor(Math.random() * lowers.length)];
  pass += numbers[Math.floor(Math.random() * numbers.length)];

  for (let i = 3; i < 10; i++) {
    pass += all[Math.floor(Math.random() * all.length)];
  }
  return pass.split('').sort(() => 0.5 - Math.random()).join('');
};

/**
 * Mapper fleksibel untuk menstandarisasi data pengguna dari respons backend
 */
export const mapUserItem = (item) => {
  if (!item) return null;

  const rawRole = item.role || item.rawRole || 'supervisor';
  const normRole = normalizeRole(rawRole);
  const roleLabel = ROLE_LABELS[normRole] || 'Pengguna';

  const rawStatus = (item.status || (item.isActive ? 'ACTIVE' : 'SUSPENDED')).toUpperCase();
  const isActive = item.isActive !== undefined 
    ? Boolean(item.isActive) 
    : (rawStatus === 'ACTIVE' || rawStatus === 'AKTIF');

  return {
    id: item.id || item._id || item.userId || `usr-${Date.now()}`,
    name: item.name || 'Pengguna Baru',
    email: item.email || item.identifier || '-',
    phone: item.phone || item.phoneNumber || '-',
    role: normRole,
    roleLabel,
    rawRole,
    branchId: item.branchId || item.branch?.id || 'b1',
    branchName: item.branch?.name || item.branchName || 'Pondok Pesantren',
    status: isActive ? 'Active' : 'Suspended',
    isActive,
    lastLogin: item.lastLogin || (isActive ? 'Hari ini, 08:30 WIB' : '12 Sep 2026, 11:20 WIB'),
    joinDate: item.createdAt || item.joinDate || new Date().toISOString(),
  };
};

/**
 * Konversi role internal frontend ke Enum yang dikenali backend
 */
export const toBackendRole = (role) => {
  if (!role) return 'SUPERVISOR';
  const r = String(role).trim().toLowerCase();
  if (r === 'operator_kantin' || r === 'canteen_staff' || r === 'kantin' || r === 'kasir') {
    return 'CANTEEN_STAFF';
  }
  if (r === 'supervisor' || r === 'spv') {
    return 'SUPERVISOR';
  }
  if (r === 'kepala_upt' || r === 'branch_admin' || r === 'admin_cabang' || r === 'kepala') {
    return 'BRANCH_ADMIN';
  }
  if (r === 'superadmin' || r === 'admin_pusat') {
    return 'SUPERADMIN';
  }
  return String(role).trim().toUpperCase();
};

/**
 * Mengambil daftar pengguna UPT dengan filter pencarian, role, dan pagination
 */
export const getUsers = async ({
  search = '',
  page = 1,
  limit = 20,
  role = 'All',
  status = 'All',
  branchId = '',
} = {}) => {
  if (isDummyMode()) {
    const { dummyStore } = await import('../dummy/store');
    let list = dummyStore.getUsers(branchId || null).map(mapUserItem);

    if (branchId && branchId !== 'All') {
      list = list.filter((u) => String(u.branchId) === String(branchId));
    }

    if (role && role !== 'All') {
      list = list.filter((u) => u.role === role || u.rawRole === role);
    }

    if (status && status !== 'All') {
      const isStatusActive = status === 'Active' || status === 'Aktif';
      list = list.filter((u) => u.isActive === isStatusActive);
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          u.roleLabel.toLowerCase().includes(q)
      );
    }

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const startIndex = (page - 1) * limit;
    const paginated = list.slice(startIndex, startIndex + limit);

    return {
      items: paginated,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages,
    };
  }

  try {
    const params = new URLSearchParams();
    if (search && search.trim()) params.append('search', search.trim());
    if (page) params.append('page', page.toString());
    if (limit) params.append('limit', limit.toString());
    if (role && role !== 'All') params.append('role', toBackendRole(role));
    if (status && status !== 'All') params.append('status', status);
    if (branchId && branchId !== 'All') params.append('branchId', branchId);

    const queryString = params.toString();
    const url = queryString ? `${USERS_ENDPOINT}?${queryString}` : USERS_ENDPOINT;

    const res = await apiFetch(url);
    const rawList = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.items)
          ? res.items
          : Array.isArray(res?.users)
            ? res.users
            : [];

    let mapped = rawList.map(mapUserItem).filter(Boolean);

    // Filter strict branchId di sisi client jika BE mengembalikan seluruh user
    if (branchId && branchId !== 'All') {
      mapped = mapped.filter((u) => String(u.branchId) === String(branchId));
    }

    return {
      items: mapped,
      total: res.total || mapped.length,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.max(1, Math.ceil((res.total || mapped.length) / limit)),
    };
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      let list = readLocalUsers().map(mapUserItem).filter(Boolean);
      if (branchId && branchId !== 'All') {
        list = list.filter((u) => String(u.branchId) === String(branchId));
      }
      if (role && role !== 'All') {
        list = list.filter((u) => u.role === role || u.rawRole === role);
      }
      if (status && status !== 'All') {
        const isStatusActive = status === 'Active' || status === 'Aktif';
        list = list.filter((u) => u.isActive === isStatusActive);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (u) =>
            u.name.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.phone.toLowerCase().includes(q) ||
            u.roleLabel.toLowerCase().includes(q)
        );
      }
      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const startIndex = (page - 1) * limit;
      return {
        items: list.slice(startIndex, startIndex + limit),
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages,
      };
    }
    return {
      items: [],
      total: 0,
      page: 1,
      limit,
      totalPages: 1,
    };
  }
};

/**
 * Mengambil detail pengguna berdasarkan ID
 */
export const getUserById = async (id) => {
  if (!id) return null;

  if (isDummyMode()) {
    const { dummyStore } = await import('../dummy/store');
    const users = dummyStore.getUsers();
    const found = users.find((u) => u.id === id);
    return found ? mapUserItem(found) : null;
  }

  try {
    const res = await apiFetch(USER_DETAIL_ENDPOINT(id));
    const data = res?.data || res?.user || res;
    return data ? mapUserItem(data) : null;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const found = readLocalUsers().find((u) => String(u.id) === String(id));
      return found ? mapUserItem(found) : null;
    }
    return null;
  }
};

/**
 * Mendaftarkan pengguna baru (Supervisor atau Operator Kopontren)
 */
export const createUser = async (data) => {
  const cleanPhone = data.phone && data.phone.trim() && data.phone.trim() !== '-' ? data.phone.trim() : null;

  if (isDummyMode()) {
    const { dummyStore } = await import('../dummy/store');
    const newUser = dummyStore.addUser({
      name: data.name.trim(),
      email: data.email.trim(),
      phone: cleanPhone || '',
      role: data.role || ROLES.SUPERVISOR,
      rawRole: toBackendRole(data.role || ROLES.SUPERVISOR),
    });
    return mapUserItem(newUser);
  }

  const user = getAuthUser();
  const effectiveBranchId = data.branchId || user?.branchId || user?.branch?.id || localStorage.getItem('sapakita_active_branch_id') || null;
  const effectiveBranchName = user?.branch?.name || user?.branchName || localStorage.getItem('sapakita_active_branch_name') || 'Pondok Pesantren';

  const payload = {
    name: data.name.trim(),
    email: data.email.trim(),
    ...(cleanPhone ? { phone: cleanPhone } : {}),
    role: toBackendRole(data.role || ROLES.SUPERVISOR),
    password: data.password,
    ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
  };

  try {
    const res = await apiFetch(USERS_ENDPOINT, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return mapUserItem(res?.data || res);
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalUsers();
      const emailLower = payload.email.toLowerCase();
      const dup = list.find((u) => (u.email || '').toLowerCase() === emailLower);
      if (dup) {
        const err = new Error(`Email ${payload.email} sudah terdaftar untuk ${dup.name}.`);
        err.status = 400;
        throw err;
      }

      const isActive = data.status ? (String(data.status).toLowerCase() === 'active' || String(data.status).toLowerCase() === 'aktif') : true;
      const passwordHash = payload.password ? await hashLocalPassword(payload.password) : null;
      const saved = {
        id: `local-staff-${Date.now()}`,
        name: payload.name,
        email: emailLower,
        phone: cleanPhone || '-',
        role: normalizeRole(data.role || payload.role),
        rawRole: payload.role,
        branchId: effectiveBranchId || 'b1',
        branchName: effectiveBranchName,
        status: isActive ? 'Active' : 'Suspended',
        isActive,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      list.push(saved);
      writeLocalUsers(list);
      return mapUserItem(saved);
    }
    throw error;
  }
};

/**
 * Mengubah data pengguna
 */
export const updateUser = async (id, data) => {
  if (!id) throw new Error('ID Pengguna diperlukan');

  if (isDummyMode()) {
    const { dummyStore } = await import('../dummy/store');
    const user = dummyStore.getUsers().find((u) => u.id === id);
    if (user) {
      Object.assign(user, data);
      return mapUserItem(user);
    }
    return null;
  }

  const cleanPhone = data.phone && data.phone.trim() && data.phone.trim() !== '-' ? data.phone.trim() : null;

  const payload = {
    ...(data.name ? { name: data.name.trim() } : {}),
    ...(data.email ? { email: data.email.trim() } : {}),
    ...(cleanPhone ? { phone: cleanPhone } : {}),
    ...(data.role ? { role: toBackendRole(data.role) } : {}),
  };

  try {
    const res = await apiFetch(USER_DETAIL_ENDPOINT(id), {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return mapUserItem(res?.data || res);
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalUsers();
      const idx = list.findIndex((u) => String(u.id) === String(id));
      if (idx < 0) return null;
      const updated = {
        ...list[idx],
        ...(payload.name ? { name: payload.name } : {}),
        ...(payload.email ? { email: payload.email.toLowerCase() } : {}),
        ...(cleanPhone ? { phone: cleanPhone } : {}),
        ...(data.role ? { role: normalizeRole(data.role), rawRole: toBackendRole(data.role) } : {}),
      };
      list[idx] = updated;
      writeLocalUsers(list);
      return mapUserItem(updated);
    }
    throw error;
  }
};

/**
 * Mengubah status aktif/nonaktif pengguna
 */
export const updateUserStatus = async (id, isActiveOrStatus) => {
  if (!id) throw new Error('ID Pengguna diperlukan');

  const isActive = typeof isActiveOrStatus === 'boolean' 
    ? isActiveOrStatus 
    : (isActiveOrStatus === 'ACTIVE' || isActiveOrStatus === 'Active' || isActiveOrStatus === 'Aktif');

  // Backend mengharapkan status enum bahasa Indonesia: 'Aktif' atau 'Nonaktif'
  const statusEnum = isActive ? 'Aktif' : 'Nonaktif';

  if (isDummyMode()) {
    const { dummyStore } = await import('../dummy/store');
    const updated = dummyStore.updateUserStatus(id, isActive);
    return mapUserItem(updated);
  }

  try {
    const res = await apiFetch(USER_STATUS_ENDPOINT(id), {
      method: 'PATCH',
      body: JSON.stringify({
        status: statusEnum,
        isActive,
      }),
    });
    return mapUserItem(res?.data || res);
  } catch (err) {
    if (isOfflineError(err)) {
      const list = readLocalUsers();
      const idx = list.findIndex((u) => String(u.id) === String(id));
      if (idx < 0) return null;
      list[idx] = {
        ...list[idx],
        isActive,
        status: isActive ? 'Active' : 'Suspended',
      };
      writeLocalUsers(list);
      return mapUserItem(list[idx]);
    }
    // Fallback ke general patch jika status endpoint ditolak
    const res = await apiFetch(USER_DETAIL_ENDPOINT(id), {
      method: 'PATCH',
      body: JSON.stringify({
        status: statusEnum,
        isActive,
      }),
    });
    return mapUserItem(res?.data || res);
  }
};

/**
 * Menghapus akun pengguna/staf pondok
 */
export const deleteUser = async (id) => {
  if (!id) throw new Error('ID Pengguna diperlukan');

  if (isDummyMode()) {
    const { dummyStore } = await import('../dummy/store');
    dummyStore.deleteUser(id);
    return { success: true, message: 'Pengguna berhasil dihapus' };
  }

  try {
    const res = await apiFetch(USER_DETAIL_ENDPOINT(id), {
      method: 'DELETE',
    });
    return res;
  } catch (error) {
    if (error?.status === 401) {
      logout();
      throw error;
    }
    if (isOfflineError(error)) {
      const list = readLocalUsers();
      writeLocalUsers(list.filter((u) => String(u.id) !== String(id)));
      return { success: true, message: 'Pengguna berhasil dihapus' };
    }
    console.error(`[UserService] Gagal menghapus pengguna (${id}):`, error?.message || error);
    throw error;
  }
};

/**
 * Reset password pengguna dengan password acak baru
 */
export const resetUserPassword = async (id, password) => {
  if (!id) throw new Error('ID Pengguna diperlukan');
  const newPassword = password || generateRandomPassword();

  if (isDummyMode()) {
    return {
      success: true,
      newPassword,
      message: 'Kata sandi berhasil direset.',
    };
  }

  try {
    const res = await apiFetch(USER_RESET_PASSWORD_ENDPOINT(id), {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });

    return {
      success: true,
      newPassword: res?.data?.temporaryPassword || newPassword,
      message: res?.message || 'Kata sandi berhasil direset.',
    };
  } catch (error) {
    if (isOfflineError(error)) {
      const list = readLocalUsers();
      const idx = list.findIndex((u) => String(u.id) === String(id));
      if (idx >= 0) {
        list[idx] = { ...list[idx], passwordHash: await hashLocalPassword(newPassword) };
        writeLocalUsers(list);
      }
      return {
        success: true,
        newPassword,
        message: 'Kata sandi berhasil direset.',
      };
    }
    throw error;
  }
};

export default {
  USERS_ENDPOINT,
  USER_DETAIL_ENDPOINT,
  USER_STATUS_ENDPOINT,
  USER_RESET_PASSWORD_ENDPOINT,
  mapUserItem,
  getUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  deleteUser,
  resetUserPassword,
  generateRandomPassword,
};

