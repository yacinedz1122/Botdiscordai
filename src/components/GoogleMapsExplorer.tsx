import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Copy, Check, ExternalLink, MapPin, Search, Star, RefreshCw, AlertCircle } from 'lucide-react';
import { Lang } from '../types';

interface ExplorerPlace {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

const DEFAULT_CENTER = { lat: 24.7136, lng: 46.6753 };

function isQuotaError(err: unknown): boolean {
  const msg = String((err as { message?: string; status?: string; code?: number })?.message ?? err ?? '');
  const status = String((err as { status?: string })?.status ?? '');
  return (
    /429|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|quota/i.test(msg) ||
    status === 'RESOURCE_EXHAUSTED' ||
    status === 'OVER_QUERY_LIMIT'
  );
}

function MapsInnerExplorer({ lang }: { lang: Lang }) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [places, setPlaces] = useState<ExplorerPlace[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<ExplorerPlace | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastAutoKeyRef = useRef<string | null>(null);

  const isAr = lang === 'ar';

  // Debounced Places API (New) AutocompleteSuggestion with session token reuse & request-key latching
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      lastAutoKeyRef.current = null;
      setSuggestions([]);
      return;
    }

    const requestKey = `${trimmed}::${lang}::${retryTick}`;
    if (lastAutoKeyRef.current === requestKey) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      lastAutoKeyRef.current = requestKey;
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: next } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          language: isAr ? 'ar' : 'en',
        });
        if (!cancelled) {
          setSuggestions(next || []);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) {
          setSuggestions([]);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query, lang, isAr, retryTick]);

  const focusPlace = useCallback(
    (place: ExplorerPlace) => {
      setSelectedPlace(place);
      if (map) {
        map.panTo(place.location);
        map.setZoom(14);
      }
    },
    [map]
  );

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;
    setSuggestions([]);
    setQuery(prediction.text?.text || '');
    setIsSearching(true);
    setSearchError(null);
    try {
      const placeObj = prediction.toPlace();
      await placeObj.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'userRatingCount', 'googleMapsURI'],
      });
      // Reset session token after concluding autocomplete session with fetchFields
      sessionTokenRef.current = null;
      const loc = placeObj.location;
      if (!loc) {
        setSearchError(isAr ? 'تعذر تحديد إحداثيات هذا المكان.' : 'Unable to determine coordinates for this place.');
        return;
      }
      const mapped: ExplorerPlace = {
        id: placeObj.id || `${loc.lat()},${loc.lng()}`,
        name: placeObj.displayName || prediction.text?.text || '',
        address: placeObj.formattedAddress || '',
        location: { lat: loc.lat(), lng: loc.lng() },
        rating: placeObj.rating ?? undefined,
        userRatingCount: placeObj.userRatingCount ?? undefined,
        googleMapsUri: placeObj.googleMapsURI ?? undefined,
      };
      setPlaces([mapped]);
      focusPlace(mapped);
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError(
        isAr
          ? 'تعذر جلب تفاصيل المكان. تحقق من الاتصال أو الحصة.'
          : 'Unable to load place details. Please check your network or quota.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleTextSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placesLib || !query.trim()) return;
    setSuggestions([]);
    setIsSearching(true);
    setSearchError(null);
    try {
      const { places: results } = await placesLib.Place.searchByText({
        textQuery: query.trim(),
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'userRatingCount', 'googleMapsURI'],
        maxResultCount: 10,
        language: isAr ? 'ar' : 'en',
      });
      const mapped: ExplorerPlace[] = (results || [])
        .filter((p) => Boolean(p.location))
        .map((p) => ({
          id: p.id || `${p.location!.lat()},${p.location!.lng()}`,
          name: p.displayName || '',
          address: p.formattedAddress || '',
          location: { lat: p.location!.lat(), lng: p.location!.lng() },
          rating: p.rating ?? undefined,
          userRatingCount: p.userRatingCount ?? undefined,
          googleMapsUri: p.googleMapsURI ?? undefined,
        }));
      setPlaces(mapped);
      if (mapped.length > 0) {
        focusPlace(mapped[0]);
      } else {
        setSearchError(isAr ? 'لم يتم العثور على نتائج مطابقة.' : 'No matching places found.');
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError(
        isAr
          ? 'تعذر البحث عن الأماكن حالياً. تحقق من الشبكة أو الحصة.'
          : 'Unable to search places right now. Please check your network or quota.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleCopyUri = (place: ExplorerPlace) => {
    const uri =
      place.googleMapsUri ||
      `https://www.google.com/maps/search/?api=1&query=${place.location.lat},${place.location.lng}`;
    void navigator.clipboard.writeText(`${place.name} — ${uri}`);
    setCopiedId(place.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === place.id ? null : prev)), 2000);
  };

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-8 text-center text-sm text-amber-200">
        <AlertCircle className="mx-auto mb-3 h-7 w-7 text-amber-400" />
        {isAr
          ? 'تعذر تحميل خرائط جوجل. تحقق من مفتاح API والحصة المتاحة.'
          : 'Unable to load Google Maps. Please verify your API key and quota.'}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Search & Results Column */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <MapPin className="h-4 w-4 text-indigo-400" />
            {isAr ? 'مستكشف خرائط جوجل' : 'Google Maps Explorer'}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {isAr
              ? 'ابحث عن أي مكان وانسخ رابطه لمشاركته مباشرة في ديسكورد مع تيرو'
              : 'Search any place and copy its link to share directly in Discord'}
          </p>
        </div>

        <form onSubmit={handleTextSearch} className="relative flex gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAr ? 'ابحث عن مطعم، مقهى، مدينة، معلم...' : 'Search restaurant, cafe, city...'}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {suggestions.length > 0 && (
              <div className="absolute inset-x-0 top-full mt-1.5 z-30 rounded-xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden max-h-60 overflow-y-auto">
                {suggestions.map((s, idx) => {
                  const mainText = s.placePrediction?.mainText?.text || s.placePrediction?.text?.text || '';
                  const subText = s.placePrediction?.secondaryText?.text || '';
                  return (
                    <button
                      type="button"
                      key={s.placePrediction?.placeId || idx}
                      onClick={() => void handleSelectSuggestion(s)}
                      className="w-full text-start px-3 py-2 text-xs hover:bg-slate-800/90 border-b border-slate-800/60 last:border-b-0 transition"
                    >
                      <div className="font-semibold text-slate-100 truncate">{mainText}</div>
                      {subText && <div className="text-[11px] text-slate-400 truncate">{subText}</div>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={isSearching || !query.trim() || !placesLib}
            className="rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 transition shrink-0"
            title={isAr ? 'بحث' : 'Search'}
          >
            {isSearching ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          </button>
        </form>

        {searchError && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => {
                setSearchError(null);
                setRetryTick((t) => t + 1);
              }}
              className="underline text-amber-300 shrink-0"
            >
              {isAr ? 'إعادة' : 'Retry'}
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-2 max-h-[340px] pr-1">
          {places.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-5 text-center text-xs text-slate-500">
              {isAr
                ? 'ابدأ بالكتابة لعرض الأماكن الحقيقية من خرائط جوجل.'
                : 'Start typing to find live places from Google Maps.'}
            </div>
          ) : (
            places.map((p) => {
              const isSelected = selectedPlace?.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => focusPlace(p)}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-950/30'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-xs text-white">{p.name}</div>
                    {typeof p.rating === 'number' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400 shrink-0">
                        <Star className="h-3 w-3 fill-amber-400" />
                        {p.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  {p.address && <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{p.address}</p>}
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyUri(p);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 transition"
                    >
                      {copiedId === p.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copiedId === p.id ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ لديسكورد' : 'Copy'}
                    </button>
                    {p.googleMapsUri && (
                      <a
                        href={p.googleMapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600/20 border border-indigo-500/30 px-2 py-1 text-[11px] text-indigo-300 hover:bg-indigo-600/30 transition"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {isAr ? 'فتح' : 'Open'}
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Interactive Map Column */}
      <div className="lg:col-span-2 rounded-2xl border border-slate-800 overflow-hidden bg-slate-950 h-[460px] relative">
        <GoogleMap
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={11}
          mapId="DEMO_MAP_ID"
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {places.map((p) => (
            <AdvancedMarker key={p.id} position={p.location} onClick={() => setSelectedPlace(p)}>
              <Pin
                background={selectedPlace?.id === p.id ? '#4f46e5' : '#0f172a'}
                borderColor="#818cf8"
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          ))}

          {selectedPlace && (
            <InfoWindow position={selectedPlace.location} onCloseClick={() => setSelectedPlace(null)}>
              <div className="text-slate-900 max-w-[220px] p-0.5">
                <div className="font-bold text-xs">{selectedPlace.name}</div>
                {selectedPlace.address && <div className="text-[11px] text-slate-600 mt-0.5">{selectedPlace.address}</div>}
                {typeof selectedPlace.rating === 'number' && (
                  <div className="text-[11px] font-semibold text-amber-600 mt-1">
                    ★ {selectedPlace.rating.toFixed(1)}
                    {selectedPlace.userRatingCount ? ` (${selectedPlace.userRatingCount})` : ''}
                  </div>
                )}
                {selectedPlace.googleMapsUri && (
                  <a
                    href={selectedPlace.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block mt-1.5 text-[11px] font-semibold text-indigo-600 underline"
                  >
                    {isAr ? 'عرض على خرائط جوجل' : 'View on Google Maps'}
                  </a>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
}

export default function GoogleMapsExplorer({ lang }: { lang: Lang }) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const isAr = lang === 'ar';

  if (!apiKey) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
        <MapPin className="mx-auto mb-3 h-8 w-8 text-indigo-400" />
        <h3 className="text-sm font-bold text-white">
          {isAr ? 'مفتاح خرائط جوجل غير مهيأ بعد' : 'Google Maps API key not configured'}
        </h3>
        <p className="text-xs text-slate-400 mt-1">
          {isAr
            ? 'فعّل خرائط جوجل من لوحة الإعدادات ليتم عرض الخريطة التفاعلية والبحث عن الأماكن.'
            : 'Enable Google Maps in Settings to activate the interactive map and place search.'}
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} language={isAr ? 'ar' : 'en'} region="SA">
      <MapsInnerExplorer lang={lang} />
    </APIProvider>
  );
}
