import React, { useState, useEffect } from 'react';
import { TripPost, TripStatus } from '../types/trip';
import { useTrips } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import { COMMON_ITEM_CATEGORIES } from '../data/mockTrips';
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
  AlertCircle,
  Check,
  User as UserIcon,
  Plane,
  Loader2,
} from 'lucide-react';

interface EditTripModalProps {
  trip: TripPost;
  onClose: () => void;
}

export const EditTripModal: React.FC<EditTripModalProps> = ({ trip, onClose }) => {
  const { updateTrip } = useTrips();
  const { user, isAdmin } = useAuth();

  const isEditingOthersTrip = Boolean(isAdmin && user && trip.userId !== user.id);

  const [departureCity, setDepartureCity] = useState(trip.departureCity || '');
  const [departureCountry, setDepartureCountry] = useState(trip.departureCountry || '');
  const [arrivalCity, setArrivalCity] = useState(trip.arrivalCity || '');
  const [arrivalCountry, setArrivalCountry] = useState(trip.arrivalCountry || '');
  const [flightNumber, setFlightNumber] = useState(trip.flightNumber || '');
  const [weightAvailable, setWeightAvailable] = useState(String(trip.weightAvailableKg || 5));
  const [weightCapacity, setWeightCapacity] = useState(String(trip.weightCapacityKg || trip.weightAvailableKg || 5));
  const [status, setStatus] = useState<TripStatus>(trip.status || 'active');
  const [serviceFeeType, setServiceFeeType] = useState<TripPost['serviceFeeType']>(trip.serviceFeeType || 'free');
  const [feeDescription, setFeeDescription] = useState(trip.feeDescription || '');

  const [lastDropOffDate, setLastDropOffDate] = useState(trip.lastDropOffDate || '');
  const [checkOutDate, setCheckOutDate] = useState(trip.checkOutDate || '');

  const [dropOffLocationNote, setDropOffLocationNote] = useState(trip.dropOffLocationNote || '');
  const [pickUpLocationNote, setPickUpLocationNote] = useState(trip.pickUpLocationNote || '');
  const [selectedAcceptedItems, setSelectedAcceptedItems] = useState<string[]>(trip.acceptedItems || []);
  const [prohibitedItemsText, setProhibitedItemsText] = useState((trip.prohibitedItems || []).join(', '));
  const [announcement, setAnnouncement] = useState(trip.announcement || '');

  const [whatsapp, setWhatsapp] = useState(trip.contacts?.whatsapp || '');
  const [viber, setViber] = useState(trip.contacts?.viber || '');
  const [telegram, setTelegram] = useState(trip.contacts?.telegram || '');
  const [facebook, setFacebook] = useState(trip.contacts?.facebook || '');
  const [phone, setPhone] = useState(trip.contacts?.phone || '');
  const [preferredContact, setPreferredContact] = useState<'whatsapp' | 'viber' | 'telegram' | 'facebook' | 'phone' | 'any'>(
    trip.contacts?.preferred || 'whatsapp'
  );

  // Traveler display info (editable when users entered wrong details)
  const [travelerName, setTravelerName] = useState(trip.traveler?.name || '');
  const [travelerBio, setTravelerBio] = useState(trip.traveler?.bio || '');
  const [travelerLanguages, setTravelerLanguages] = useState((trip.traveler?.languages || ['English']).join(', '));

  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDepartureCity(trip.departureCity || '');
    setDepartureCountry(trip.departureCountry || '');
    setArrivalCity(trip.arrivalCity || '');
    setArrivalCountry(trip.arrivalCountry || '');
    setFlightNumber(trip.flightNumber || '');
    setWeightAvailable(String(trip.weightAvailableKg || 5));
    setWeightCapacity(String(trip.weightCapacityKg || trip.weightAvailableKg || 5));
    setStatus(trip.status || 'active');
    setServiceFeeType(trip.serviceFeeType || 'free');
    setFeeDescription(trip.feeDescription || '');
    setLastDropOffDate(trip.lastDropOffDate || '');
    setCheckOutDate(trip.checkOutDate || '');
    setDropOffLocationNote(trip.dropOffLocationNote || '');
    setPickUpLocationNote(trip.pickUpLocationNote || '');
    setSelectedAcceptedItems(trip.acceptedItems || []);
    setProhibitedItemsText((trip.prohibitedItems || []).join(', '));
    setAnnouncement(trip.announcement || '');
    setWhatsapp(trip.contacts?.whatsapp || '');
    setViber(trip.contacts?.viber || '');
    setTelegram(trip.contacts?.telegram || '');
    setFacebook(trip.contacts?.facebook || '');
    setPhone(trip.contacts?.phone || '');
    setPreferredContact(trip.contacts?.preferred || 'whatsapp');
    setTravelerName(trip.traveler?.name || '');
    setTravelerBio(trip.traveler?.bio || '');
    setTravelerLanguages((trip.traveler?.languages || ['English']).join(', '));
    setFormError(null);
  }, [trip]);

  const toggleItem = (category: string) => {
    setSelectedAcceptedItems((prev) =>
      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!departureCity.trim() || !arrivalCity.trim()) {
      setFormError('Please provide both Departure and Arrival cities.');
      return;
    }

    if (!lastDropOffDate || !checkOutDate) {
      setFormError('Please select both Drop-off and Delivery dates.');
      return;
    }

    if (checkOutDate < lastDropOffDate) {
      setFormError('Delivery date cannot be earlier than the drop-off date.');
      return;
    }

    const availableKg = Number(weightAvailable);
    const capacityKg = Math.max(Number(weightCapacity) || availableKg, availableKg);
    if (!Number.isFinite(availableKg) || availableKg < 0.5 || availableKg > 200 || capacityKg > 200) {
      setFormError('Available weight must be between 0.5 kg and 200 kg.');
      return;
    }

    if (!whatsapp.trim() && !viber.trim() && !telegram.trim() && !facebook.trim() && !phone.trim()) {
      setFormError('Please enter at least one contact channel (WhatsApp, Telegram, Facebook, Viber, or Phone Number).');
      return;
    }

    if (!travelerName.trim()) {
      setFormError('Traveler name cannot be empty.');
      return;
    }

    setIsSaving(true);
    try {
      const parsedProhibited = prohibitedItemsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedLanguages = travelerLanguages
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await updateTrip(trip.id, {
        departureCity: departureCity.trim(),
        departureCountry: departureCountry.trim() || 'Global',
        arrivalCity: arrivalCity.trim(),
        arrivalCountry: arrivalCountry.trim() || 'Global',
        flightNumber: flightNumber.trim(),
        lastDropOffDate,
        checkOutDate,
        departureDate: lastDropOffDate,
        arrivalDate: checkOutDate,
        weightAvailableKg: availableKg,
        weightCapacityKg: capacityKg,
        serviceFeeType,
        feeDescription: feeDescription.trim() || 'Free peer-to-peer baggage carrier',
        status,
        dropOffLocationNote: dropOffLocationNote.trim(),
        pickUpLocationNote: pickUpLocationNote.trim(),
        acceptedItems: selectedAcceptedItems,
        prohibitedItems: parsedProhibited,
        announcement: announcement.trim(),
        contacts: {
          whatsapp: whatsapp.trim(),
          viber: viber.trim(),
          telegram: telegram.trim().replace(/^@+/, ''),
          facebook: facebook.trim(),
          phone: phone.trim(),
          preferred: preferredContact,
        },
        traveler: {
          ...trip.traveler,
          name: travelerName.trim(),
          bio: travelerBio.trim(),
          languages: parsedLanguages.length > 0 ? parsedLanguages : ['English'],
        },
      });
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save changes.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800">
        {/* Header */}
        <div className="sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Luggage className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                  Edit Trip Listing
                </h2>
                {isEditingOthersTrip && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    <ShieldCheck className="w-3 h-3" />
                    Admin Override
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEditingOthersTrip
                  ? `Editing listing on behalf of ${trip.traveler?.name || 'traveler'}`
                  : 'Update route, dates, weight, contacts, or announcement'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
            aria-label="Close edit modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 text-sm">
          {formError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Section 1: Route, Capacity & Status */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-600" />
              1. Route, Baggage &amp; Status
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Departure City *
                </label>
                <CitySelect
                  required
                  value={departureCity}
                  onChange={(city, country) => {
                    setDepartureCity(city);
                    if (country) setDepartureCountry(country);
                  }}
                  placeholder="Departure city"
                  ariaLabel="Edit Departure City"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Departure Country
                </label>
                <CountrySelect
                  value={departureCountry}
                  onChange={setDepartureCountry}
                  placeholder="Departure country"
                  ariaLabel="Edit Departure Country"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Arrival City *
                </label>
                <CitySelect
                  required
                  value={arrivalCity}
                  onChange={(city, country) => {
                    setArrivalCity(city);
                    if (country) setArrivalCountry(country);
                  }}
                  placeholder="Arrival city"
                  ariaLabel="Edit Arrival City"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Arrival Country
                </label>
                <CountrySelect
                  value={arrivalCountry}
                  onChange={setArrivalCountry}
                  placeholder="Arrival country"
                  ariaLabel="Edit Arrival Country"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Available Weight (kg) *
                </label>
                <input
                  type="number"
                  required
                  min="0.5"
                  max="200"
                  step="0.5"
                  value={weightAvailable}
                  onChange={(e) => setWeightAvailable(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Total Capacity (kg)
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="200"
                  step="0.5"
                  value={weightCapacity}
                  onChange={(e) => setWeightCapacity(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Listing Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TripStatus)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="active">Active</option>
                  <option value="fully_booked">Fully Booked</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Flight Number (Optional)
                </label>
                <div className="relative">
                  <Plane className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    maxLength={20}
                    value={flightNumber}
                    onChange={(e) => setFlightNumber(e.target.value)}
                    placeholder="e.g. TG 303"
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Service Fee Type
                </label>
                <select
                  value={serviceFeeType}
                  onChange={(e) => setServiceFeeType(e.target.value as TripPost['serviceFeeType'])}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="free">Free</option>
                  <option value="voluntary_tip">Voluntary Tip</option>
                  <option value="shared_cost">Shared Cost</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Fee Note
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={feeDescription}
                  onChange={(e) => setFeeDescription(e.target.value)}
                  placeholder="Free peer-to-peer carrier"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Key Dates */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              2. Key Dates (Drop-Off &amp; Delivery)
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40 rounded-xl">
                <label className="block text-xs font-bold text-rose-900 dark:text-rose-300 mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  Last Drop-Off Date *
                </label>
                <input
                  type="date"
                  required
                  value={lastDropOffDate}
                  onChange={(e) => {
                    const nextDrop = e.target.value;
                    setLastDropOffDate(nextDrop);
                    if (checkOutDate < nextDrop) {
                      setCheckOutDate(nextDrop);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40 rounded-xl">
                <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-300 mb-1">
                  Check-Out / Delivery Date *
                </label>
                <input
                  type="date"
                  required
                  min={lastDropOffDate}
                  value={checkOutDate}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Locations & Parcel Guidelines */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              3. Handover Locations &amp; Parcel Types
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Departure Handover Spot
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={dropOffLocationNote}
                  onChange={(e) => setDropOffLocationNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Destination Pickup Spot
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={pickUpLocationNote}
                  onChange={(e) => setPickUpLocationNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {COMMON_ITEM_CATEGORIES.map((cat) => (
                <label
                  key={cat}
                  className={`flex items-center gap-2 p-2 rounded-xl border transition-colors cursor-pointer ${
                    selectedAcceptedItems.includes(cat)
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800 text-slate-900 dark:text-amber-100 font-medium'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedAcceptedItems.includes(cat)}
                    onChange={() => toggleItem(cat)}
                    className="rounded text-amber-500"
                  />
                  <span>{cat}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Prohibited Items (comma-separated)
              </label>
              <input
                type="text"
                value={prohibitedItemsText}
                onChange={(e) => setProhibitedItemsText(e.target.value)}
                placeholder="Illegal items, Batteries, Uninspected packages"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Section 4: Announcement */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              4. Trip Announcement &amp; Notes
            </h4>
            <textarea
              rows={3}
              maxLength={2000}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white leading-relaxed"
            />
          </div>

          {/* Section 5: Traveler Display Info */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-indigo-500" />
              5. Traveler Listing Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Traveler Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={travelerName}
                  onChange={(e) => setTravelerName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Languages (comma-separated)
                </label>
                <input
                  type="text"
                  value={travelerLanguages}
                  onChange={(e) => setTravelerLanguages(e.target.value)}
                  placeholder="English, Burmese"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Traveler Bio
              </label>
              <input
                type="text"
                maxLength={400}
                value={travelerBio}
                onChange={(e) => setTravelerBio(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Section 6: Contacts */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/80 -mx-6 -mb-6 p-6 rounded-b-3xl">
            <h4 className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider">
              6. Contact Channels *
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  WhatsApp
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Send className="w-3.5 h-3.5 text-sky-500" />
                  Telegram
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Facebook className="w-3.5 h-3.5 text-blue-600" />
                  Facebook
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <PhoneCall className="w-3.5 h-3.5 text-purple-600" />
                  Viber
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={viber}
                  onChange={(e) => setViber(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300" />
                  Phone Number
                </label>
                <input
                  type="tel"
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+66 81 234 5678"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-4 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Preferred:</span>
              {(['whatsapp', 'telegram', 'facebook', 'viber', 'phone'] as const).map((channel) => (
                <label key={channel} className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300 capitalize">
                  <input
                    type="radio"
                    name="edit_preferred_contact"
                    checked={preferredContact === channel}
                    onChange={() => setPreferredContact(channel)}
                  />
                  <span>{channel}</span>
                </label>
              ))}
            </div>

            <div className="pt-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-blue-600/25 cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
