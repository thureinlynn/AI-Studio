import React, { useState, useRef } from 'react';
import { useTrips } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { COMMON_ITEM_CATEGORIES } from '../data/mockTrips';
import { TripPost } from '../types/trip';
import { findDuplicateActiveTrip, formatMemberSince } from '../utils/tripUtils';
import { normalizeAvatarUrl, handleAvatarImageError, isGoogleVerifiedUser } from '../utils/userUtils';
import { GoogleVerifiedBadge } from './GoogleVerifiedBadge';
import { CountrySelect } from './CountrySelect';
import { CitySelect } from './CitySelect';
import {
  X,
  MapPin,
  Calendar,
  Clock,
  MessageCircle,
  Send,
  Phone,
  PhoneCall,
  Facebook,
  Luggage,
  ShieldCheck,
  LogIn,
  AlertCircle,
  CheckCircle2,
  User,
  Plus,
} from 'lucide-react';

export const PostTripModal: React.FC = () => {
  const { trips, isPostModalOpen, closePostModal, addNewTrip, updateTrip, openTripDetail, openAuthModal } = useTrips();
  const { user, isAuthenticated } = useAuth();
  const { t } = useLanguage();

  // Form states initialized blank and clean for production launch
  const [departureCity, setDepartureCity] = useState('');
  const [departureCountry, setDepartureCountry] = useState('');
  const [arrivalCity, setArrivalCity] = useState('');
  const [arrivalCountry, setArrivalCountry] = useState('');
  const [weightAvailable, setWeightAvailable] = useState<string>('');
  
  // Date helpers
  const getTomorrowStr = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const tomorrowStr = getTomorrowStr();

  // Key Dates: Drop-off (deadline) and Delivery / Check-out - completely blank
  const [lastDropOffDate, setLastDropOffDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');

  const [announcement, setAnnouncement] = useState('');
  const [dropOffLocationNote, setDropOffLocationNote] = useState('');
  const [pickUpLocationNote, setPickUpLocationNote] = useState('');
  const [selectedAcceptedItems, setSelectedAcceptedItems] = useState<string[]>([]);

  // Contacts
  const [whatsapp, setWhatsapp] = useState(user?.contacts?.whatsapp || '');
  const [viber, setViber] = useState(user?.contacts?.viber || '');
  const [telegram, setTelegram] = useState(user?.contacts?.telegram || '');
  const [facebook, setFacebook] = useState((user?.contacts as any)?.facebook || '');
  const [phone, setPhone] = useState(user?.contacts?.phone || '');
  const [preferredContact, setPreferredContact] = useState<'whatsapp' | 'viber' | 'telegram' | 'facebook' | 'phone'>('whatsapp');

  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateTrip, setDuplicateTrip] = useState<TripPost | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successTrip, setSuccessTrip] = useState<TripPost | null>(null);
  const isSubmittingRef = useRef(false);
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  const scrollModalToTop = () => {
    modalCardRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setDepartureCity('');
    setDepartureCountry('');
    setArrivalCity('');
    setArrivalCountry('');
    setWeightAvailable('');
    setLastDropOffDate('');
    setCheckOutDate('');
    setAnnouncement('');
    setDropOffLocationNote('');
    setPickUpLocationNote('');
    setSelectedAcceptedItems([]);
    setWhatsapp(user?.contacts?.whatsapp || '');
    setViber(user?.contacts?.viber || '');
    setTelegram(user?.contacts?.telegram || '');
    setFacebook((user?.contacts as any)?.facebook || '');
    setPhone(user?.contacts?.phone || '');
    setFormError(null);
    setDuplicateTrip(null);
    setIsSubmitting(false);
    isSubmittingRef.current = false;
    setSuccessTrip(null);
  };

  // Sync contacts if user logs in while modal is open
  React.useEffect(() => {
    if (user?.contacts) {
      if (!whatsapp) setWhatsapp(user.contacts.whatsapp || '');
      if (!viber) setViber(user.contacts.viber || '');
      if (!telegram) setTelegram(user.contacts.telegram || '');
      if (!facebook) setFacebook((user.contacts as any)?.facebook || '');
      if (!phone) setPhone(user.contacts.phone || '');
    }
  }, [user]);

  if (!isPostModalOpen) return null;

  const toggleItem = (category: string) => {
    if (selectedAcceptedItems.includes(category)) {
      setSelectedAcceptedItems(selectedAcceptedItems.filter((i) => i !== category));
    } else {
      setSelectedAcceptedItems([...selectedAcceptedItems, category]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    setFormError(null);
    setDuplicateTrip(null);

    if (!user) {
      setFormError('You must be logged in to post trip information.');
      scrollModalToTop();
      return;
    }

    if (!departureCity.trim() || !arrivalCity.trim()) {
      setFormError('Please provide both Departure and Arrival cities.');
      scrollModalToTop();
      return;
    }

    if (!lastDropOffDate || !checkOutDate) {
      setFormError('Please select both Drop-off and Delivery dates.');
      scrollModalToTop();
      return;
    }

    // Drop off date must be not current date and cannot be added earlier than current date
    const today = new Date().toISOString().split('T')[0];
    if (lastDropOffDate <= today) {
      setFormError('Drop-off date cannot be today or in the past. It must be a future date.');
      scrollModalToTop();
      return;
    }

    // Delivery date can't be earlier than drop-off date
    if (checkOutDate < lastDropOffDate) {
      setFormError('Delivery date cannot be earlier than the drop-off date.');
      scrollModalToTop();
      return;
    }

    const weightVal = Number(weightAvailable);
    if (!weightVal || weightVal <= 0) {
      setFormError('Please enter available luggage weight (minimum 0.5 kg).');
      scrollModalToTop();
      return;
    }

    if (!whatsapp.trim() && !viber.trim() && !telegram.trim() && !facebook.trim() && !phone.trim()) {
      setFormError('Please enter at least one contact channel (WhatsApp, Telegram, Facebook, Viber, or Phone Number).');
      scrollModalToTop();
      return;
    }

    if (!announcement.trim()) {
      setFormError('Please write an information announcement describing your trip and luggage conditions.');
      scrollModalToTop();
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const existingDuplicate = findDuplicateActiveTrip(trips, {
        userId: user.id,
        departureCity: departureCity.trim(),
        arrivalCity: arrivalCity.trim(),
        lastDropOffDate,
        checkOutDate,
        announcement: announcement.trim(),
      });

      if (existingDuplicate) {
        setDuplicateTrip(existingDuplicate);
        scrollModalToTop();
        return;
      }

      // Create the new trip post
      const createdTrip = addNewTrip({
        userId: user.id,
        departureCity: departureCity.trim(),
        departureCountry: departureCountry.trim() || 'Global',
        arrivalCity: arrivalCity.trim(),
        arrivalCountry: arrivalCountry.trim() || 'Global',
        lastDropOffDate,
        checkOutDate,
        departureDate: lastDropOffDate,
        arrivalDate: checkOutDate,
        weightCapacityKg: weightVal,
        weightAvailableKg: weightVal,
        serviceFeeType: 'free',
        feeDescription: 'Free peer-to-peer baggage carrier',
        announcement: announcement.trim(),
        dropOffLocationNote: dropOffLocationNote.trim(),
        pickUpLocationNote: pickUpLocationNote.trim(),
        acceptedItems: selectedAcceptedItems,
        prohibitedItems: [
          'Illegal items or narcotics',
          'Batteries & hazardous chemicals',
          'Uninspected sealed packages',
          'Restricted commercial goods',
        ],
        contacts: {
          whatsapp: whatsapp.trim(),
          viber: viber.trim(),
          telegram: telegram.trim(),
          facebook: facebook.trim(),
          phone: phone.trim(),
          preferred: preferredContact,
        },
        traveler: {
          name: user.name,
          avatarUrl: normalizeAvatarUrl(user.avatarUrl, user.id, user),
          rating: 5.0,
          reviewCount: 1,
          tripsCompleted: 0,
          isVerified: false,
          isGoogleVerified: isGoogleVerifiedUser(user),
          authProvider: user.authProvider || (isGoogleVerifiedUser(user) ? 'google' : 'password'),
          createdAt: user.createdAt || new Date().toISOString(),
          memberSince: formatMemberSince(user.createdAt || user.memberSince),
          bio: user.bio || 'Community traveler sharing extra luggage allowance.',
          languages: user.languages || ['English'],
        },
      });

      setSuccessTrip(createdTrip);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleUpdateDuplicateTrip = async () => {
    if (!duplicateTrip || isSubmittingRef.current) return;
    const weightVal = Number(weightAvailable) || duplicateTrip.weightAvailableKg;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const updated = await updateTrip(duplicateTrip.id, {
        departureCountry: departureCountry.trim() || duplicateTrip.departureCountry,
        arrivalCountry: arrivalCountry.trim() || duplicateTrip.arrivalCountry,
        weightCapacityKg: weightVal,
        weightAvailableKg: weightVal,
        announcement: announcement.trim() || duplicateTrip.announcement,
        dropOffLocationNote: dropOffLocationNote.trim(),
        pickUpLocationNote: pickUpLocationNote.trim(),
        acceptedItems: selectedAcceptedItems,
        contacts: {
          whatsapp: whatsapp.trim(),
          viber: viber.trim(),
          telegram: telegram.trim(),
          facebook: facebook.trim(),
          phone: phone.trim(),
          preferred: preferredContact,
        },
      });
      setDuplicateTrip(null);
      setSuccessTrip(updated || duplicateTrip);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (successTrip) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
        <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 text-center space-y-5">
          <div className="w-16 h-16 rounded-3xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
            <CheckCircle2 className="w-9 h-9 stroke-[2.2]" />
          </div>

          <div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 mb-2">
              Successfully Published
            </span>
            <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              Trip Has Been Listed!
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed max-w-sm mx-auto">
              Your baggage space from <strong className="text-slate-900 dark:text-white">{successTrip.departureCity}</strong> to <strong className="text-slate-900 dark:text-white">{successTrip.arrivalCity}</strong> ({successTrip.weightAvailableKg} kg spare capacity) is now live on the LuuKyone community bulletin.
            </p>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700/80 text-left space-y-2 text-xs">
            <div className="flex justify-between items-center text-slate-500 dark:text-slate-400">
              <span>Drop-off Deadline:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{successTrip.lastDropOffDate}</span>
            </div>
            <div className="flex justify-between items-center text-slate-500 dark:text-slate-400">
              <span>Delivery Date:</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{successTrip.checkOutDate}</span>
            </div>
            <div className="flex justify-between items-center text-slate-500 dark:text-slate-400">
              <span>Status:</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">Active</span>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                const tripId = successTrip.id;
                resetForm();
                closePostModal();
                openTripDetail(tripId);
              }}
              className="w-full sm:w-auto px-5 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-blue-600/25 cursor-pointer"
            >
              View Listing Details
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm();
                closePostModal();
              }}
              className="w-full sm:w-auto px-5 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer"
            >
              Back to Browse
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div ref={modalCardRef} className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800">
        
        {/* Modal Header */}
        <div className="sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8.5 h-8.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white flex items-center justify-center shadow-md shadow-blue-600/25">
              <Luggage className="w-4 h-4 stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Post a Traveler Trip
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Share your extra baggage allowance with senders
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              resetForm();
              closePostModal();
            }}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Barrier Notice if user is not logged in */}
        {!isAuthenticated || !user ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <LogIn className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">
                Traveler Login Required
              </h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto mt-1 leading-relaxed">
                To keep our classified community secure and prevent spam, travelers must be logged in before posting their flight and baggage details.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={openAuthModal}
                className="w-full sm:w-auto px-6 py-3 bg-[#1e60d5] hover:bg-[#1952ba] text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-[#1e60d5]/25 cursor-pointer flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>Log In or Create Traveler Account</span>
              </button>
            </div>
          </div>
        ) : (
          /* Trip Form */
          <form onSubmit={handleSubmit} className="p-6 space-y-6 text-sm">
            
            {/* Logged in traveler banner */}
            <div className="flex items-center p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-slate-200 dark:ring-slate-700">
                  <img
                    src={normalizeAvatarUrl(user.avatarUrl, user.id, user)}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => handleAvatarImageError(e, user.id)}
                  />
                </div>
                <div>
                  <div className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                    <span>Posting as {user.name}</span>
                    {isGoogleVerifiedUser(user) && <GoogleVerifiedBadge />}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {user.email}
                  </div>
                </div>
              </div>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {duplicateTrip && (
              <div
                role="alert"
                className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/70 rounded-2xl text-amber-950 dark:text-amber-200 text-xs space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-sm">
                      Duplicate Trip Detected — Matching Listing Already Active
                    </div>
                    <p className="text-amber-800 dark:text-amber-300/90 leading-relaxed">
                      You already have an active listing from{' '}
                      <strong>{duplicateTrip.departureCity}</strong> to{' '}
                      <strong>{duplicateTrip.arrivalCity}</strong> ({duplicateTrip.lastDropOffDate} to{' '}
                      {duplicateTrip.checkOutDate}, {duplicateTrip.weightAvailableKg} kg) with the same trip announcement. If this is another trip on the same date, please update the announcement details so senders can tell them apart.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const existingId = duplicateTrip.id;
                      resetForm();
                      closePostModal();
                      openTripDetail(existingId);
                    }}
                    className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100/70 dark:hover:bg-slate-800 text-amber-900 dark:text-amber-200 font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    View Existing Listing
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleUpdateDuplicateTrip}
                    className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                  >
                    Update Existing Listing Instead
                  </button>
                </div>
              </div>
            )}

            {/* Section 1: Route & Flight */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-600" />
                1. Travel Route & Baggage Space
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="departure-city-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Departure City *
                  </label>
                  <CitySelect
                    id="departure-city-select"
                    required
                    value={departureCity}
                    onChange={(city, country) => {
                      setDepartureCity(city);
                      if (duplicateTrip) setDuplicateTrip(null);
                      if (country && !departureCountry) {
                        setDepartureCountry(country);
                      }
                    }}
                    placeholder="Select or type city (e.g. Bangkok)"
                    ariaLabel="Departure City"
                  />
                </div>
                <div>
                  <label htmlFor="departure-country-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Departure Country
                  </label>
                  <CountrySelect
                    id="departure-country-select"
                    value={departureCountry}
                    onChange={setDepartureCountry}
                    placeholder="Select country (e.g. Thailand)"
                    ariaLabel="Departure Country"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="arrival-city-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Arrival City *
                  </label>
                  <CitySelect
                    id="arrival-city-select"
                    required
                    value={arrivalCity}
                    onChange={(city, country) => {
                      setArrivalCity(city);
                      if (duplicateTrip) setDuplicateTrip(null);
                      if (country && !arrivalCountry) {
                        setArrivalCountry(country);
                      }
                    }}
                    placeholder="Select or type city (e.g. Yangon)"
                    ariaLabel="Arrival City"
                  />
                </div>
                <div>
                  <label htmlFor="arrival-country-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Arrival Country
                  </label>
                  <CountrySelect
                    id="arrival-country-select"
                    value={arrivalCountry}
                    onChange={setArrivalCountry}
                    placeholder="Select country (e.g. Myanmar)"
                    ariaLabel="Arrival Country"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Luggage className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Available Luggage Weight (kg) *
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-normal">
                    Spare baggage capacity
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    required
                    min="0.5"
                    max="100"
                    step="0.5"
                    value={weightAvailable}
                    onChange={(e) => setWeightAvailable(e.target.value)}
                    placeholder="e.g. 5, 10, or 23"
                    className="w-full pl-3.5 pr-14 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  />
                  <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-xs font-bold text-slate-500 dark:text-slate-400">
                    kg
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Key Dates (Drop-Off and Delivery) */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                2. Key Dates (Drop-Off & Delivery)
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Last Drop Off Date */}
                <div className="p-3 bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40 rounded-xl transition-colors">
                  <label className="block text-xs font-bold text-rose-900 dark:text-rose-300 mb-1 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    Last Drop-Off Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={tomorrowStr}
                    value={lastDropOffDate}
                    onChange={(e) => {
                      const newDropOff = e.target.value;
                      setLastDropOffDate(newDropOff);
                      if (duplicateTrip) setDuplicateTrip(null);
                      if (checkOutDate < newDropOff) {
                        setCheckOutDate(newDropOff);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 block">
                    Must be after today (deadline for senders)
                  </span>
                </div>

                {/* Check Out / Delivery Date */}
                <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40 rounded-xl transition-colors">
                  <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-300 mb-1 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Check-Out / Delivery Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={lastDropOffDate || tomorrowStr}
                    value={checkOutDate}
                    onChange={(e) => {
                      setCheckOutDate(e.target.value);
                      if (duplicateTrip) setDuplicateTrip(null);
                    }}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 block">
                    When receiver can collect the item (on or after drop-off)
                  </span>
                </div>
              </div>
            </div>

            {/* Section 3: Handover & Pickup Locations */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600" />
                {t('postSectionLocations')}
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('postDropOffLocationLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={dropOffLocationNote}
                    onChange={(e) => setDropOffLocationNote(e.target.value)}
                    placeholder="e.g. BTS Asok or Suvarnabhumi Airport Gate 4"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('postPickUpLocationLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={pickUpLocationNote}
                    onChange={(e) => setPickUpLocationNote(e.target.value)}
                    placeholder="e.g. Junction City Mall or Yangon Airport Arrival Hall"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              {/* Accepted items checklist */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Accepted Parcel Types
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {COMMON_ITEM_CATEGORIES.map((cat) => (
                    <label
                      key={cat}
                      className={`flex items-center gap-2 p-2 rounded-xl border transition-colors cursor-pointer ${
                        selectedAcceptedItems.includes(cat)
                          ? 'bg-amber-50 dark:bg-amber-950/45 border-amber-300 dark:border-amber-700 text-slate-900 dark:text-amber-200 font-medium'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedAcceptedItems.includes(cat)}
                        onChange={() => toggleItem(cat)}
                        className="rounded text-amber-500 focus:ring-amber-400"
                      />
                      <span>{cat}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* Section 4: Information Announcement */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Luggage className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                4. Trip Announcement & Information Notice *
              </h4>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-normal">
                Describe flight notes, space dimensions, handover timing, and any condition requirements.
              </p>

              <textarea
                required
                rows={3}
                maxLength={2000}
                value={announcement}
                onChange={(e) => {
                  setAnnouncement(e.target.value);
                  if (duplicateTrip) setDuplicateTrip(null);
                }}
                placeholder="e.g. Flying direct on Singapore Airlines SQ 638. Have 10 kg spare checked bag space. Can take sealed local snacks, clothes, or documents. Items must be inspected before packing. Drop off before 6 PM on Nov 11 at BTS Asok..."
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 leading-relaxed transition-colors"
              />
            </div>

            {/* Section 5: Mandatory Contact Preferences (WhatsApp, Telegram, Facebook, Viber) */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/80 -mx-6 -mb-6 p-6 rounded-b-3xl transition-colors">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  5. Contact Channels (WhatsApp, Telegram, Facebook, Viber, Phone) *
                </h4>
                <span className="text-[10px] text-amber-800 dark:text-amber-300 font-bold bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 rounded border border-amber-200/60 dark:border-amber-900/40">
                  Direct Contact Buttons
                </span>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                These will generate direct clickable contact buttons on your trip post for senders to connect instantly.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* WhatsApp */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    WhatsApp Number
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value.replace(/\s+/g, ''))}
                    placeholder="+66812345678"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                {/* Telegram */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Send className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                    Telegram Handle
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={telegram}
                    onChange={(e) => setTelegram(e.target.value)}
                    placeholder="@traveler_username"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                {/* Facebook Account Link */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Facebook className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Facebook Account Link / Username
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={facebook}
                    onChange={(e) => setFacebook(e.target.value)}
                    placeholder="https://facebook.com/username or @username"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                {/* Viber */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <PhoneCall className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    Viber Number
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={viber}
                    onChange={(e) => setViber(e.target.value.replace(/\s+/g, ''))}
                    placeholder="+95912345678"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                {/* Phone Number */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300" />
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\s+/g, ''))}
                    placeholder="+66812345678 or +95912345678"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
                  />
                </div>
              </div>

              {/* Preferred Contact Radio */}
              <div className="pt-2 flex flex-wrap items-center gap-4 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Preferred channel:</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="radio"
                    name="preferred_contact"
                    checked={preferredContact === 'whatsapp'}
                    onChange={() => setPreferredContact('whatsapp')}
                    className="text-amber-500"
                  />
                  <span>WhatsApp</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="radio"
                    name="preferred_contact"
                    checked={preferredContact === 'telegram'}
                    onChange={() => setPreferredContact('telegram')}
                    className="text-amber-500"
                  />
                  <span>Telegram</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="radio"
                    name="preferred_contact"
                    checked={preferredContact === 'facebook'}
                    onChange={() => setPreferredContact('facebook')}
                    className="text-amber-500"
                  />
                  <span>Facebook</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="radio"
                    name="preferred_contact"
                    checked={preferredContact === 'viber'}
                    onChange={() => setPreferredContact('viber')}
                    className="text-amber-500"
                  />
                  <span>Viber</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="radio"
                    name="preferred_contact"
                    checked={preferredContact === 'phone'}
                    onChange={() => setPreferredContact('phone')}
                    className="text-amber-500"
                  />
                  <span>Phone</span>
                </label>
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    closePostModal();
                  }}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                >
                  {t('postCancelBtn')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-blue-600/25 active:scale-[0.98] cursor-pointer flex items-center gap-2 border border-blue-400/30"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>{isSubmitting ? 'Posting...' : t('postSubmitBtn')}</span>
                </button>
              </div>
            </div>

          </form>
        )}

      </div>
    </div>
  );
};
