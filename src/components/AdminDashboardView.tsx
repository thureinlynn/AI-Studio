import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useTrips } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import { TripPost, TripStatus } from '../types/trip';
import { User } from '../types/user';
import { auth, db } from '../firebase';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { formatDateDisplay, isDropOffDatePassed } from '../utils/tripUtils';
import { EXCLUSIVE_ADMIN_EMAIL } from '../utils/authUtils';
import { AdminCargoPartnersSection } from './AdminCargoPartnersSection';
import {
  ShieldCheck,
  Search,
  Pencil,
  Trash2,
  ExternalLink,
  Users,
  Luggage,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  X,
  Check,
  Loader2,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Truck,
} from 'lucide-react';

interface ManagedUserRecord extends User {
  source?: 'firestore' | 'server' | 'trip';
}

export const AdminDashboardView: React.FC = () => {
  const {
    trips,
    cargoPartners,
    openEditTripModal,
    openTripDetail,
    deleteTrip,
    updateTrip,
    syncUserFieldsToTrips,
    openAuthModal,
  } = useTrips();
  const { user, isAdmin, getAuthHeaders, updateLocalUserIfMatching } = useAuth();

  const [section, setSection] = useState<'trips' | 'users' | 'partners'>('trips');
  const [tripQuery, setTripQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'fully_booked' | 'completed' | 'expired'>('all');
  const [tripPage, setTripPage] = useState(1);

  const [usersList, setUsersList] = useState<ManagedUserRecord[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUserRecord | null>(null);
  const [isCreateAdminOpen, setIsCreateAdminOpen] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Edit user form state
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editTelegram, setEditTelegram] = useState('');
  const [editFacebook, setEditFacebook] = useState('');
  const [editViber, setEditViber] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLanguages, setEditLanguages] = useState('');
  const [syncToUserTrips, setSyncToUserTrips] = useState(true);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [editUserError, setEditUserError] = useState<string | null>(null);

  // Create User account form state
  const [newAccName, setNewAccName] = useState('');
  const [newAccEmail, setNewAccEmail] = useState('');
  const [newAccPassword, setNewAccPassword] = useState('');
  const [newAccWhatsapp, setNewAccWhatsapp] = useState('');
  const [newAccTelegram, setNewAccTelegram] = useState('');
  const [newAccPhone, setNewAccPhone] = useState('');
  const [isCreatingAcc, setIsCreatingAcc] = useState(false);
  const [createAccError, setCreateAccError] = useState<string | null>(null);

  const loadManagedUsers = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingUsers(true);
    const mergedMap = new Map<string, ManagedUserRecord>();

    // 1. Derive traveler records from trips so even offline/legacy trip posters appear
    for (const t of trips) {
      if (!t.userId) continue;
      if (!mergedMap.has(t.userId)) {
        mergedMap.set(t.userId, {
          id: t.userId,
          name: t.traveler?.name || 'Traveler',
          email: '',
          avatarUrl: t.traveler?.avatarUrl || '',
          bio: t.traveler?.bio || '',
          isVerified: Boolean(t.traveler?.isVerified),
          contacts: {
            whatsapp: t.contacts?.whatsapp || '',
            viber: t.contacts?.viber || '',
            telegram: t.contacts?.telegram || '',
            facebook: t.contacts?.facebook || '',
            phone: t.contacts?.phone || '',
            preferred: t.contacts?.preferred || 'whatsapp',
          },
          tripsCount: 1,
          languages: t.traveler?.languages || ['English'],
          role: 'user',
          source: 'trip',
        });
      }
    }

    // 2. Fetch Firestore users collection if authenticated with Firebase
    if (auth.currentUser) {
      try {
        const snap = await getDocs(collection(db, 'users'));
        snap.forEach((docSnap) => {
          const d = docSnap.data() as User;
          const id = docSnap.id;
          const normalizedEmail = (d.email || '').trim().toLowerCase();
          mergedMap.set(id, {
            ...mergedMap.get(id),
            ...d,
            id,
            role: normalizedEmail === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user',
            source: 'firestore',
          });
        });
      } catch {
        // Ignore if Firestore rules disallow list for non-primary admin
      }
    }

    // 3. Fetch server users via /api/admin/users
    try {
      const headers = await getAuthHeaders();
      if (headers.Authorization) {
        const res = await fetch('/api/admin/users', { headers });
        if (res.ok) {
          const serverUsers = (await res.json()) as User[];
          if (Array.isArray(serverUsers)) {
            for (const su of serverUsers) {
              const normalizedEmail = (su.email || '').trim().toLowerCase();
              mergedMap.set(su.id, {
                ...mergedMap.get(su.id),
                ...su,
                role: normalizedEmail === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user',
                source: 'server',
              });
            }
          }
        }
      }
    } catch {}

    const list = Array.from(mergedMap.values()).sort((a, b) => {
      if (a.role === 'admin' && b.role !== 'admin') return -1;
      if (a.role !== 'admin' && b.role === 'admin') return 1;
      return (a.name || '').localeCompare(b.name || '');
    });

    setUsersList(list);
    setIsLoadingUsers(false);
  }, [isAdmin, trips, getAuthHeaders]);

  useEffect(() => {
    if (isAdmin && section === 'users') {
      loadManagedUsers();
    }
  }, [isAdmin, section, loadManagedUsers]);

  const filteredTrips = useMemo(() => {
    const q = tripQuery.trim().toLowerCase();
    return trips.filter((t) => {
      const isExpired = isDropOffDatePassed(t.lastDropOffDate);
      if (statusFilter === 'active' && (t.status !== 'active' || isExpired)) return false;
      if (statusFilter === 'fully_booked' && t.status !== 'fully_booked') return false;
      if (statusFilter === 'completed' && t.status !== 'completed') return false;
      if (statusFilter === 'expired' && !isExpired) return false;

      if (!q) return true;
      return (
        t.departureCity.toLowerCase().includes(q) ||
        t.arrivalCity.toLowerCase().includes(q) ||
        t.departureCountry.toLowerCase().includes(q) ||
        t.arrivalCountry.toLowerCase().includes(q) ||
        (t.traveler?.name || '').toLowerCase().includes(q) ||
        (t.announcement || '').toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }, [trips, tripQuery, statusFilter]);

  const ITEMS_PER_PAGE = 10;
  const totalTripPages = Math.max(1, Math.ceil(filteredTrips.length / ITEMS_PER_PAGE));
  const safeTripPage = Math.min(tripPage, totalTripPages);
  const paginatedTrips = filteredTrips.slice((safeTripPage - 1) * ITEMS_PER_PAGE, safeTripPage * ITEMS_PER_PAGE);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.id || '').toLowerCase().includes(q)
    );
  }, [usersList, userQuery]);

  const USERS_PER_PAGE = 20;
  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PER_PAGE));
  const safeUserPage = Math.min(userPage, totalUserPages);
  const paginatedUsers = filteredUsers.slice((safeUserPage - 1) * USERS_PER_PAGE, safeUserPage * USERS_PER_PAGE);

  const openEditUserModal = (target: ManagedUserRecord) => {
    setEditUserError(null);
    setEditingUser(target);
    setEditName(target.name || '');
    setEditBio(target.bio || '');
    setEditWhatsapp(target.contacts?.whatsapp || '');
    setEditTelegram(target.contacts?.telegram || '');
    setEditFacebook(target.contacts?.facebook || '');
    setEditViber(target.contacts?.viber || '');
    setEditPhone(target.contacts?.phone || '');
    setEditLanguages((target.languages || ['English', 'Myanmar']).join(', '));
    setSyncToUserTrips(true);
  };

  const handleSaveUserChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editName.trim()) {
      setEditUserError('Full Name is required.');
      return;
    }

    setEditUserError(null);
    setIsSavingUser(true);
    setFeedbackBanner(null);

    const parsedLanguages = editLanguages
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const isExclusiveAdminTarget =
      (editingUser.email || '').trim().toLowerCase() === EXCLUSIVE_ADMIN_EMAIL;
    const enforcedRole: 'user' | 'admin' = isExclusiveAdminTarget ? 'admin' : 'user';

    const updatedUser: ManagedUserRecord = {
      ...editingUser,
      name: editName.trim(),
      bio: editBio.trim(),
      role: enforcedRole,
      contacts: {
        ...editingUser.contacts,
        whatsapp: editWhatsapp.trim(),
        telegram: editTelegram.trim().replace(/^@+/, ''),
        facebook: editFacebook.trim(),
        viber: editViber.trim(),
        phone: editPhone.trim(),
        preferred: editingUser.contacts?.preferred || 'whatsapp',
      },
      languages: parsedLanguages.length > 0 ? parsedLanguages : ['English'],
    };

    try {
      // 1. Update Firestore user profile doc if Firebase authenticated
      if (auth.currentUser && !editingUser.id.startsWith('admin-')) {
        await setDoc(
          doc(db, 'users', editingUser.id),
          {
            id: editingUser.id,
            name: updatedUser.name,
            bio: updatedUser.bio,
            role: updatedUser.role,
            contacts: updatedUser.contacts,
            languages: updatedUser.languages,
            ...(updatedUser.email ? { email: updatedUser.email } : {}),
          },
          { merge: true }
        ).catch(() => {});
      }

      // 2. Persist via /api/admin/users/:id
      const headers = await getAuthHeaders();
      if (headers.Authorization) {
        const res = await fetch(`/api/admin/users/${encodeURIComponent(editingUser.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            ...updatedUser,
            syncTrips: syncToUserTrips,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || 'Failed to save user changes.');
        }
      }

      // 3. Optionally sync updated traveler info across their trips
      if (syncToUserTrips) {
        await syncUserFieldsToTrips(updatedUser);
      }

      updateLocalUserIfMatching(updatedUser);
      setUsersList((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));
      setEditingUser(null);
      setFeedbackBanner({
        type: 'success',
        message: `Updated ${updatedUser.name}'s profile${syncToUserTrips ? ' and synced to their trip listings' : ''}.`,
      });
    } catch (err: any) {
      const msg = err?.message || 'Failed to save user changes.';
      setEditUserError(msg);
      setFeedbackBanner({ type: 'error', message: msg });
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleCreateAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackBanner(null);
    setCreateAccError(null);

    const cleanEmail = newAccEmail.trim().toLowerCase();
    if (!newAccName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || newAccPassword.length < 8) {
      const msg = 'Full Name, valid email address, and password (at least 8 characters) are required.';
      setCreateAccError(msg);
      setFeedbackBanner({
        type: 'error',
        message: msg,
      });
      return;
    }

    setIsCreatingAcc(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        const msg = 'Verified admin authentication token required.';
        setCreateAccError(msg);
        setFeedbackBanner({ type: 'error', message: msg });
        setIsCreatingAcc(false);
        return;
      }

      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: newAccName.trim(),
          email: cleanEmail,
          password: newAccPassword,
          role: cleanEmail === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user',
          contacts: {
            whatsapp: newAccWhatsapp.trim(),
            telegram: newAccTelegram.trim().replace(/^@+/, ''),
            phone: newAccPhone.trim(),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error || 'Could not create account.';
        setCreateAccError(msg);
        setFeedbackBanner({ type: 'error', message: msg });
      } else {
        setIsCreateAdminOpen(false);
        setCreateAccError(null);
        setNewAccName('');
        setNewAccEmail('');
        setNewAccPassword('');
        setNewAccWhatsapp('');
        setNewAccTelegram('');
        setNewAccPhone('');
        await loadManagedUsers();
        setFeedbackBanner({
          type: 'success',
          message: `Account for ${data.email} (${data.role}) is ready.`,
        });
      }
    } catch {
      const msg = 'Failed to connect to server.';
      setCreateAccError(msg);
      setFeedbackBanner({ type: 'error', message: msg });
    } finally {
      setIsCreatingAcc(false);
    }
  };

  if (!isAdmin || !user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Administrator Access Required</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Please sign in with an authorized administrator account to edit trips and traveler information.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold text-xs rounded-xl cursor-pointer shadow-sm"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              Admin Console
            </span>
            <h2 className="text-2xl font-extrabold text-slate-950 dark:text-white">
              Manage All Trips, Users &amp; Cargo Services
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Edit any trip listing, traveler profile, or cargo service page on LuuKyone.
          </p>
        </div>

        {/* Sub-tab Switcher */}
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold self-start">
          <button
            type="button"
            onClick={() => setSection('trips')}
            className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              section === 'trips'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Luggage className="w-3.5 h-3.5" />
            <span>All Trips ({trips.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('users')}
            className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              section === 'users'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Users &amp; Admins</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('partners')}
            className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              section === 'partners'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Cargo Services ({cargoPartners.length})</span>
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button type="button" onClick={() => setFeedbackBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {section === 'trips' ? (
        <div className="space-y-4">
          {/* Search & Status Filter */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={tripQuery}
                onChange={(e) => {
                  setTripQuery(e.target.value);
                  setTripPage(1);
                }}
                placeholder="Search city, country, traveler name, or trip ID..."
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setTripPage(1);
              }}
              aria-label="Filter trips by status"
              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Statuses ({trips.length})</option>
              <option value="active">Active Only</option>
              <option value="fully_booked">Fully Booked</option>
              <option value="completed">Completed</option>
              <option value="expired">Past Drop-off</option>
            </select>
          </div>

          {paginatedTrips.length === 0 ? (
            <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              No trips match your current filter.
            </div>
          ) : (
            <div className="space-y-3">
              {paginatedTrips.map((trip: TripPost) => {
                const expired = isDropOffDatePassed(trip.lastDropOffDate);
                return (
                  <div
                    key={trip.id}
                    data-admin-trip-id={trip.id}
                    className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                          <span>{trip.departureCity}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-blue-500" />
                          <span>{trip.arrivalCity}</span>
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">
                          {trip.weightAvailableKg} kg
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${
                            trip.status === 'active' && !expired
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : trip.status === 'fully_booked'
                              ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {expired && trip.status === 'active' ? 'Past Drop-off' : trip.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          Traveler: <strong className="text-slate-900 dark:text-white">{trip.traveler?.name || 'Traveler'}</strong>
                        </span>
                        <span>Drop-off: {formatDateDisplay(trip.lastDropOffDate)}</span>
                        <span>Delivery: {formatDateDisplay(trip.checkOutDate)}</span>
                        <span className="text-[11px] text-slate-400 font-mono truncate max-w-[200px]">
                          ID: {trip.id}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={trip.status}
                        aria-label={`Change status for ${trip.departureCity} to ${trip.arrivalCity}`}
                        onChange={(e) => updateTrip(trip.id, { status: e.target.value as TripStatus })}
                        className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <option value="active">Active</option>
                        <option value="fully_booked">Fully Booked</option>
                        <option value="completed">Completed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => openEditTripModal(trip)}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Trip</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openTripDetail(trip.id)}
                        className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors cursor-pointer"
                        title="View Trip Detail"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteTrip(trip.id)}
                        className="p-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 rounded-xl border border-rose-200/70 dark:border-rose-900/60 transition-colors cursor-pointer"
                        title="Delete Trip"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalTripPages > 1 && (
            <div className="pt-3 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Page {safeTripPage} of {totalTripPages} ({filteredTrips.length} trips)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeTripPage <= 1}
                  onClick={() => setTripPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={safeTripPage >= totalTripPages}
                  onClick={() => setTripPage((p) => Math.min(totalTripPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : section === 'users' ? (
        <div className="space-y-4">
          {/* Users Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userQuery}
                onChange={(e) => {
                  setUserQuery(e.target.value);
                  setUserPage(1);
                }}
                placeholder="Search users by name, email, or user ID..."
                className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadManagedUsers}
                className="px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUsers ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                onClick={() => setIsCreateAdminOpen(true)}
                className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add User Account</span>
              </button>
            </div>
          </div>

          {isLoadingUsers && usersList.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading users...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              No users found.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {paginatedUsers.map((u) => (
                  <div
                    key={u.id}
                    data-admin-user-id={u.id}
                    className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">{u.name}</h4>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            u.role === 'admin'
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {u.role === 'admin' ? 'Admin' : 'Traveler'}
                        </span>
                      </div>
                      {u.email && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">{u.email}</div>
                      )}
                      {u.bio && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{u.bio}</p>
                      )}
                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-2 pt-0.5">
                        {u.contacts?.whatsapp && <span>WA: {u.contacts.whatsapp}</span>}
                        {u.contacts?.telegram && <span>TG: @{u.contacts.telegram}</span>}
                        {u.contacts?.viber && <span>Viber: {u.contacts.viber}</span>}
                        {u.contacts?.phone && <span>Phone: {u.contacts.phone}</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEditUserModal(u)}
                      className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Info</span>
                    </button>
                  </div>
                ))}
              </div>

              {totalUserPages > 1 && (
                <div className="pt-3 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Page {safeUserPage} of {totalUserPages} ({filteredUsers.length} users)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeUserPage <= 1}
                      onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={safeUserPage >= totalUserPages}
                      onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <AdminCargoPartnersSection onFeedback={setFeedbackBanner} />
      )}

      {/* Edit User Info Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Edit User Information</h3>
                <p className="text-xs text-slate-500 font-mono">{editingUser.email || editingUser.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleSaveUserChanges} className="space-y-3 text-xs">
              {editUserError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-medium"
                >
                  {editUserError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Account Role</label>
                  <div className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 font-semibold">
                    {(editingUser.email || '').trim().toLowerCase() === EXCLUSIVE_ADMIN_EMAIL
                      ? 'Exclusive Administrator'
                      : 'Traveler (Standard User)'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Bio</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={editWhatsapp}
                    onChange={(e) => setEditWhatsapp(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Telegram</label>
                  <input
                    type="text"
                    value={editTelegram}
                    onChange={(e) => setEditTelegram(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Facebook</label>
                  <input
                    type="text"
                    value={editFacebook}
                    onChange={(e) => setEditFacebook(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Viber</label>
                  <input
                    type="text"
                    value={editViber}
                    onChange={(e) => setEditViber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+66 81 234 5678"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Languages (comma-separated)
                </label>
                <input
                  type="text"
                  value={editLanguages}
                  onChange={(e) => setEditLanguages(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={syncToUserTrips}
                  onChange={(e) => setSyncToUserTrips(e.target.checked)}
                />
                <span>Also update traveler name, bio &amp; contacts on all trips posted by this user</span>
              </label>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingUser}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSavingUser ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Save User Info</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Admin / User Account Modal */}
      {isCreateAdminOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Add User Account</h3>
                <p className="text-xs text-slate-500">Only {EXCLUSIVE_ADMIN_EMAIL} holds Admin privileges.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateAdminOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleCreateAdminAccount} className="space-y-3 text-xs">
              {createAccError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-medium"
                >
                  {createAccError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newAccName}
                  onChange={(e) => setNewAccName(e.target.value)}
                  placeholder="e.g. Traveler Name"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={newAccEmail}
                  onChange={(e) => setNewAccEmail(e.target.value)}
                  placeholder="traveler@example.com"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Password * (min 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newAccPassword}
                  onChange={(e) => setNewAccPassword(e.target.value)}
                  placeholder="Strong password"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newAccWhatsapp}
                  onChange={(e) => setNewAccWhatsapp(e.target.value)}
                  placeholder="WhatsApp (optional)"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newAccTelegram}
                  onChange={(e) => setNewAccTelegram(e.target.value)}
                  placeholder="Telegram (optional)"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
                <input
                  type="tel"
                  value={newAccPhone}
                  onChange={(e) => setNewAccPhone(e.target.value)}
                  placeholder="Phone Number (optional)"
                  className="col-span-2 w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateAdminOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingAcc}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isCreatingAcc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                  <span>Create Account</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
