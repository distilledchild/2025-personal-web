import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Plane, Dumbbell, BarChart3, ChevronLeft, ChevronRight, PersonStanding, Footprints, Bike, Palette, MapPin, X, UploadCloud, Save, Loader2, Pencil, Trash2 } from 'lucide-react';
import { ComposableMap, Geographies, Geography, Marker, Annotation } from 'react-simple-maps';
import { geoCentroid } from 'd3-geo';
import { API_URL } from '../utils/apiConfig';
import { fetchMemberRole, getStoredUserProfile, subscribeToUserProfileChanges } from '../utils/auth';
import {
    ComposedChart,
    Line,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    LineChart,
    Tooltip,
    Legend,
    ResponsiveContainer,
    BarChart,
    Cell
} from 'recharts';
import { PageHeader } from '../components/PageHeader';
import { Pagination } from '../components/Pagination';
import { DataTable, DataTableColumn } from '../components/DataTable';
import GoldMarketWorkspace from '../components/GoldMarketWorkspace';
import { ArtMuseumGallery } from '../components/ArtMuseumGallery';
import { ArtMuseum, fetchArtMap } from '../utils/artGallery';

const geoUrl = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";
const artMapWidth = 800;
const artMapHeadingSize = 'text-2xl';
const artMapScale = 1.2;
const artPinPath = 'M12 0C7.31 0 3.5 3.81 3.5 8.5c0 6.12 8.5 15.5 8.5 15.5s8.5-9.38 8.5-15.5C20.5 3.81 16.69 0 12 0zm0 11.75c-1.79 0-3.25-1.46-3.25-3.25S10.21 5.25 12 5.25s3.25 1.46 3.25 3.25-1.46 3.25-3.25 3.25z';
const hiddenAnalysisIds = new Set(['2', '3']);

// Mock Data for Visualizations (Topic 4)
const mockInteractionData = Array.from({ length: 50 }, (_, i) => ({
    pos: i * 1000,
    enhancer: Math.abs(Math.sin(i * 0.1) * 100) + Math.random() * 20,
    interaction: Math.abs(Math.cos(i * 0.1) * 0.8) + Math.random() * 0.1,
    ctcf: Math.random() > 0.8 ? 1 : 0
}));

// State info interface and data
interface StateInfo {
    code: string;
    name: string;
    status: 'NOT_VISITED' | 'VISITED' | 'STAYED';
    fips_code: string;
}

// Strava activity interface and data
interface StravaActivity {
    id: number;
    activity_id?: number;
    _id?: string;
    name: string;
    distance: number;
    distance_unit?: 'km' | 'mi';
    moving_time: number;
    elapsed_time: number;
    total_elevation_gain: number;
    type: string;
    sport_type: string;
    start_date: string;
    start_date_local?: string;
    average_speed: number;
    max_speed: number;
    location_text?: string;
    device_text?: string;
    average_pace_text?: string;
    source_timezone?: string;
    ocr_text?: string;
}

interface MonthlyStats {
    walk: { distance: number; count: number };
    bike: { distance: number; count: number };
    run: { distance: number; count: number };
}

interface WorkoutScreenshotDraft {
    editingActivityId?: number | string;
    name: string;
    sport_type: string;
    distanceValue: string;
    distanceUnit: 'km' | 'mi';
    movingTimeText: string;
    startDateLocal: string;
    totalElevationGain: string;
    location_text: string;
    device_text: string;
    average_pace_text: string;
    source_timezone: string;
    ocr_text: string;
}

const isRideActivity = (sportType: string): boolean => {
    const normalized = sportType.toLowerCase();
    return normalized.includes('ride') || normalized === 'bike' || normalized === 'virtualride';
};

const formatPacePerKm = (distanceMeters: number, movingTimeSeconds: number): string => {
    if (!distanceMeters || !movingTimeSeconds) return '-';

    const secondsPerKm = movingTimeSeconds / (distanceMeters / 1000);
    const minutes = Math.floor(secondsPerKm / 60);
    const seconds = Math.round(secondsPerKm % 60);

    if (seconds === 60) {
        return `${minutes + 1}:00 /km`;
    }

    return `${minutes}:${String(seconds).padStart(2, '0')} /km`;
};

const formatDurationText = (seconds: number): string => {
    const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const remainingSeconds = safeSeconds % 60;

    return hours > 0
        ? `${hours}h ${minutes}m ${remainingSeconds}s`
        : `${minutes}m ${remainingSeconds}s`;
};

const parseDurationText = (value: string): number => {
    const text = value.toLowerCase().replace(/\s+/g, ' ').trim();
    const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*h/);
    const minuteMatch = text.match(/(\d+(?:\.\d+)?)\s*m/);
    const secondMatch = text.match(/(\d+(?:\.\d+)?)\s*s/);

    if (hourMatch || minuteMatch || secondMatch) {
        return Math.round(
            (Number(hourMatch?.[1] || 0) * 3600) +
            (Number(minuteMatch?.[1] || 0) * 60) +
            Number(secondMatch?.[1] || 0)
        );
    }

    const clockMatch = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!clockMatch) return 0;

    const first = Number(clockMatch[1]);
    const second = Number(clockMatch[2]);
    const third = clockMatch[3] ? Number(clockMatch[3]) : null;

    return third === null ? (first * 60) + second : (first * 3600) + (second * 60) + third;
};

const toDateTimeLocalInput = (value?: string | null): string => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const offsetMs = date.getTimezoneOffset() * 60 * 1000;
    return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
};

const fromDateTimeLocalInput = (value: string): string => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

const formatDistanceKm = (value: number): string => `${Number(value || 0).toFixed(1)} km`;

const getBrowserTimeZone = (): string => {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
        return '';
    }
};




// Helper function to calculate monthly statistics
const calculateMonthlyStats = (activities: StravaActivity[], targetDate: Date): MonthlyStats => {
    const currentMonth = targetDate.getMonth();
    const currentYear = targetDate.getFullYear();

    const stats: MonthlyStats = {
        walk: { distance: 0, count: 0 },
        bike: { distance: 0, count: 0 },
        run: { distance: 0, count: 0 }
    };

    activities.forEach(activity => {
        const activityDate = new Date(activity.start_date);
        if (activityDate.getMonth() === currentMonth && activityDate.getFullYear() === currentYear) {
            const sportType = activity.sport_type.toLowerCase();
            if (sportType === 'walk') {
                stats.walk.distance += activity.distance / 1000; // Convert to km
                stats.walk.count += 1;
            } else if (sportType === 'ride' || sportType === 'bike' || sportType === 'virtualride') {
                stats.bike.distance += activity.distance / 1000;
                stats.bike.count += 1;
            } else if (sportType === 'run' || sportType === 'running') {
                stats.run.distance += activity.distance / 1000;
                stats.run.count += 1;
            }
        }
    });

    return stats;
};

// Helper function to get workout days in current month
const getWorkoutDays = (activities: StravaActivity[], targetDate: Date): Set<number> => {
    const currentMonth = targetDate.getMonth();
    const currentYear = targetDate.getFullYear();
    const workoutDays = new Set<number>();

    activities.forEach(activity => {
        const activityDate = new Date(activity.start_date);
        if (activityDate.getMonth() === currentMonth && activityDate.getFullYear() === currentYear) {
            workoutDays.add(activityDate.getDate());
        }
    });

    return workoutDays;
};

// Helper function to generate calendar days
const generateCalendarDays = (targetDate: Date) => {
    const year = targetDate.getFullYear();
    const month = targetDate.getMonth();

    // Get first day of month (0 = Sunday, 1 = Monday, etc.)
    const firstDay = new Date(year, month, 1).getDay();
    // Adjust so Monday = 0 (subtract 1, and handle Sunday)
    const firstDayAdjusted = firstDay === 0 ? 6 : firstDay - 1;

    // Get total days in month
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const days: (number | null)[] = [];

    // Add empty cells for days before month starts
    for (let i = 0; i < firstDayAdjusted; i++) {
        days.push(null);
    }

    // Add days of month
    for (let i = 1; i <= daysInMonth; i++) {
        days.push(i);
    }

    return days;
};

type ArtMapData = Awaited<ReturnType<typeof fetchArtMap>>;
type ArtMapLoad = { status: 'loading' | 'error' } | { status: 'ready'; map: ArtMapData };

function ArtMuseumMap() {
    const [load, setLoad] = useState<ArtMapLoad>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const [hoveredState, setHoveredState] = useState<string | null>(null);
    const [focusedState, setFocusedState] = useState<string | null>(null);
    const [hoveredPin, setHoveredPin] = useState<string | null>(null);
    const [pinStack, setPinStack] = useState<string[]>([]);
    const [stateStack, setStateStack] = useState<string[]>([]);
    const [readyState, setReadyState] = useState<string | null>(null);
    const [selectedMuseum, setSelectedMuseum] = useState<ArtMuseum | null>(null);
    const [pinFocus, setPinFocus] = useState<{ state: string } | null>(null);
    const mapRef = useRef<HTMLDivElement>(null);
    const leaveTimer = useRef<number | undefined>(undefined);
    const activeState = selectedMuseum?.state ?? hoveredState ?? focusedState;

    useEffect(() => {
        const controller = new AbortController();
        let disposed = false;
        fetchArtMap(controller)
            .then(map => { if (!disposed) setLoad({ status: 'ready', map }); })
            .catch(() => {
                controller.abort();
                if (!disposed) setLoad({ status: 'error' });
            });
        return () => {
            disposed = true;
            controller.abort();
        };
    }, [attempt]);

    useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

    useLayoutEffect(() => {
        if (!activeState) return;
        if (stateStack[stateStack.length - 1] !== activeState) {
            setReadyState(null);
            setStateStack(stack => [...stack.filter(state => state !== activeState), activeState]);
            return;
        }
        if (readyState === activeState) return;
        let innerFrame = 0;
        const outerFrame = window.requestAnimationFrame(() => {
            innerFrame = window.requestAnimationFrame(() => {
                setReadyState(activeState);
            });
        });
        return () => {
            window.cancelAnimationFrame(outerFrame);
            window.cancelAnimationFrame(innerFrame);
        };
    }, [activeState, stateStack, readyState]);

    useEffect(() => {
        if (!pinFocus || readyState !== pinFocus.state) return;
        const map: HTMLDivElement | null = mapRef.current;
        const pins = map?.querySelectorAll<SVGGElement>('[data-museum-pin]');
        Array.from(pins ?? []).find(pin => pin.dataset.artState === pinFocus.state)?.focus();
        setPinFocus(null);
    }, [pinFocus, readyState]);

    useEffect(() => {
        if (!focusedState || selectedMuseum) return;
        const clearOnPointerMove = (event: PointerEvent) => {
            if (event.pointerType !== 'touch' && event.target instanceof Node && !mapRef.current?.contains(event.target)) {
                setFocusedState(null);
                setHoveredState(null);
                setHoveredPin(null);
            }
        };
        window.addEventListener('pointermove', clearOnPointerMove);
        return () => window.removeEventListener('pointermove', clearOnPointerMove);
    }, [focusedState, selectedMuseum]);

    const scheduleCollapse = () => {
        if (leaveTimer.current !== undefined) return;
        // Allow the pointer to cross the small gap to an offshore or offset pin.
        leaveTimer.current = window.setTimeout(() => {
            leaveTimer.current = undefined;
            setHoveredState(null);
            setFocusedState(null);
            setHoveredPin(null);
        }, 160);
    };

    const trackPointer = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === 'touch' || selectedMuseum) return;
        const state = (event.target as Element).closest('[data-art-state]')?.getAttribute('data-art-state');
        if (!state) {
            scheduleCollapse();
            return;
        }
        window.clearTimeout(leaveTimer.current);
        leaveTimer.current = undefined;
        setHoveredState(state);
    };

    const raisePin = (pinId: string) => {
        setHoveredPin(pinId);
        setPinStack(stack => stack[stack.length - 1] === pinId
            ? stack
            : [...stack.filter(id => id !== pinId), pinId]);
    };

    if (load.status === 'loading') return <p role="status" className="py-12 text-slate-600">Loading the museum map…</p>;
    if (load.status === 'error') return (
        <div className="rounded-2xl border border-slate-200 p-8 text-slate-700">
            <p role="alert">Could not load the museum map.</p>
            <button type="button" className="mt-3 rounded-md bg-slate-100 px-3 py-2 font-medium outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                onMouseDown={event => event.preventDefault()}
                onClick={() => {
                    setLoad({ status: 'loading' });
                    setAttempt(current => current + 1);
                }}>
                Retry museum map
            </button>
        </div>
    );
    if (load.status !== 'ready') return null;

    const museumsByFips = new Map<string, ArtMuseum[]>();
    const stateFipsCodes = new Set(load.map.topology.objects.states.geometries.map(geometry => geometry.id));
    for (const museum of load.map.museums) {
        if (!museum.fips_code || !museum.coordinates || !stateFipsCodes.has(museum.fips_code)) continue;
        const museums = museumsByFips.get(museum.fips_code) ?? [];
        museums.push(museum);
        museumsByFips.set(museum.fips_code, museums);
    }
    if (museumsByFips.size === 0) return <p role="status" className="py-12 text-slate-600">No museums available on the map.</p>;
    const getStateOrder = (fipsCode: string) => {
        const state = museumsByFips.get(fipsCode)?.[0].state;
        return state ? stateStack.indexOf(state) : -1;
    };

    return (
        <>
            <div ref={mapRef}
                className="relative flex w-full justify-center rounded-2xl border border-slate-100 bg-slate-50 p-4 md:p-8"
                onPointerOver={trackPointer} onPointerMove={trackPointer}
                onPointerLeave={event => {
                    if (event.pointerType !== 'touch' && !selectedMuseum) scheduleCollapse();
                }}
                onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setFocusedState(null);
                }}>
                <ComposableMap width={artMapWidth} className="w-full max-w-4xl" projection="geoAlbersUsa"
                    style={{ overflow: 'visible' }}>
                    <defs>
                        <filter id="state-shadow" x="-50%" y="-50%" width="200%" height="200%">
                            <feDropShadow dx="0" dy="0" stdDeviation="15" floodOpacity="0.5" />
                        </filter>
                        <path id="art-map-pin-shape" d={artPinPath} fill="#DC2626" stroke="#FFFFFF" />
                    </defs>
                    <Geographies geography={load.map.topology}>
                        {({ geographies, path }) => (
                            <>
                                {geographies.map(geo => {
                                    const state = museumsByFips.get(geo.id)?.[0].state;
                                    return (
                                        <Geography key={geo.rsmKey} geography={geo} stroke="#CBD5E1" strokeWidth={0.5}
                                            className={state ? 'art-map-state-base cursor-pointer' : ''}
                                            fill={state ? '#FFCC80' : '#FFFFFF'}
                                            data-art-state={state} tabIndex={state ? 0 : -1}
                                            role={state ? 'button' : undefined}
                                            aria-label={state ? `Show museums in ${geo.properties.name}` : undefined}
                                            aria-expanded={state ? activeState === state : undefined}
                                            onMouseDown={event => event.preventDefault()}
                                            onFocus={event => {
                                                if (state && event.currentTarget.matches(':focus-visible')) {
                                                    setHoveredState(null);
                                                    setFocusedState(state);
                                                }
                                            }}
                                            onClick={() => { if (state) setFocusedState(state); }}
                                            onKeyDown={event => {
                                                if (!state || (event.key !== 'Enter' && event.key !== ' ')) return;
                                                event.preventDefault();
                                                setHoveredState(null);
                                                setFocusedState(state);
                                                setPinFocus({ state });
                                            }}
                                        />
                                    );
                                })}
                                {[...geographies].sort((a, b) => getStateOrder(a.id) - getStateOrder(b.id)).map(geo => {
                                    const museums = museumsByFips.get(geo.id);
                                    if (!museums) return null;
                                    const state = museums[0].state;
                                    const active = activeState === state && stateStack[stateStack.length - 1] === state && readyState === state;
                                    const [x, y] = path.centroid(geo);
                                    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
                                    const locations = new Map<string, ArtMuseum[]>();
                                    for (const museum of museums) {
                                        const location = String(museum.coordinates);
                                        const group = locations.get(location) ?? [];
                                        group.push(museum);
                                        locations.set(location, group);
                                    }
                                    const pins = Array.from(locations.values()).flatMap(group => group.map((museum, index) => ({
                                        museum,
                                        offset: (index - (group.length - 1) / 2) * 24
                                    })));
                                    const raisedPins = pinStack.flatMap(pinId => {
                                        const pin = pins.find(({ museum }) => museum.museum_code === pinId);
                                        return pin ? [pin] : [];
                                    });
                                    return (
                                        <g key={`${geo.rsmKey}-expansion`} className="art-map-state-expanded" data-active={active}
                                            style={{ transformOrigin: `${x}px ${y}px`, '--art-map-scale': artMapScale } as React.CSSProperties}>
                                            <path d={geo.svgPath} fill="#FFA300" filter="url(#state-shadow)" className="art-map-state-shadow" />
                                            <path d={geo.svgPath} stroke="#CBD5E1" data-art-state={state} className="art-map-state-shape" />
                                            <g className="art-map-state-pins" aria-hidden={!active}>
                                                {pins.map(({ museum, offset }) => {
                                                    const pinId = museum.museum_code;
                                                    const open = (pin: SVGGElement, focusPin: boolean) => {
                                                        if (selectedMuseum) return;
                                                        if (focusPin) {
                                                            pin.focus();
                                                        } else {
                                                            pin.blur();
                                                        }
                                                        setSelectedMuseum(museum);
                                                    };
                                                    return (
                                                        <Marker key={pinId} coordinates={museum.coordinates}>
                                                            <g transform={`scale(${1 / artMapScale}) translate(${offset}, 0)`}>
                                                                <g data-museum-pin="" data-art-state={state} role="button"
                                                                    tabIndex={active ? 0 : -1} aria-label={museum.museum_name}
                                                                    aria-description={museum.city_name || museum.city || undefined}
                                                                    className="art-map-pin cursor-pointer outline-none focus:outline-none focus-visible:outline-none"
                                                                    transform="translate(-12, -24)"
                                                                    onMouseDown={event => event.preventDefault()}
                                                                    onMouseEnter={() => raisePin(pinId)}
                                                                    onMouseLeave={() => setHoveredPin(current => current === pinId ? null : current)}
                                                                    onFocus={event => {
                                                                        if (event.currentTarget.matches(':focus-visible')) {
                                                                            setFocusedState(state);
                                                                            raisePin(pinId);
                                                                        }
                                                                    }}
                                                                    onBlur={() => setHoveredPin(current => current === pinId ? null : current)}
                                                                    onClick={event => open(event.currentTarget, false)}
                                                                    onKeyDown={event => {
                                                                        if (event.key !== 'Enter' && event.key !== ' ') return;
                                                                        event.preventDefault();
                                                                        open(event.currentTarget, true);
                                                                    }}>
                                                                    <rect width="24" height="26" y="-1" fill="transparent" />
                                                                    {!pinStack.includes(pinId) && <use href="#art-map-pin-shape" />}
                                                                </g>
                                                            </g>
                                                        </Marker>
                                                    );
                                                })}
                                                {/* Paint raised pins in hover order while their pointer and focus targets stay in place. */}
                                                {raisedPins.map(({ museum, offset }) => (
                                                    <Marker key={`raised-${museum.museum_code}`} coordinates={museum.coordinates}
                                                        aria-hidden="true" pointerEvents="none">
                                                        <g transform={`scale(${1 / artMapScale}) translate(${offset}, 0)`}>
                                                            <use href="#art-map-pin-shape" transform="translate(-12, -24)" />
                                                        </g>
                                                    </Marker>
                                                ))}
                                                {pins.map(({ museum, offset }) => (
                                                    <Marker key={`label-${museum.museum_code}`} coordinates={museum.coordinates}
                                                        aria-hidden="true" pointerEvents="none">
                                                        <g transform={`scale(${1 / artMapScale}) translate(${offset}, 0)`}>
                                                            <text textAnchor="middle" y="-72" className="art-map-pin-label"
                                                                data-visible={active && hoveredPin === museum.museum_code}>
                                                                <tspan x="0" fontWeight="600">{museum.museum_name}</tspan>
                                                                <tspan x="0" dy="24" fill="currentColor" className="text-slate-500">
                                                                    {museum.city_name || museum.city}
                                                                </tspan>
                                                            </text>
                                                        </g>
                                                    </Marker>
                                                ))}
                                            </g>
                                        </g>
                                    );
                                })}
                            </>
                        )}
                    </Geographies>
                </ComposableMap>
            </div>
            {selectedMuseum && (
                <ArtMuseumGallery key={selectedMuseum.museum_code} museum={selectedMuseum}
                    onClose={() => {
                        setFocusedState(selectedMuseum.state);
                        setSelectedMuseum(null);
                    }} />
            )}
        </>
    );
}

export const Interests: React.FC<{ isAuthorized: boolean }> = ({ isAuthorized }) => {
    const { submenu, subId } = useParams<{ submenu?: string; subId?: string }>();
    const navigate = useNavigate();

    // Determine active tab from URL, default to 'travel'
    const activeTab = (submenu as 'travel' | 'workout' | 'art' | 'analysis' | 'data') || 'travel';
    const [adminCheckLoading, setAdminCheckLoading] = useState(true);

    useEffect(() => {
        if (activeTab === 'data') {
            navigate(`/interests/analysis/${subId || '1'}`, { replace: true });
            return;
        }

        if (activeTab === 'analysis' && !subId) {
            navigate('/interests/analysis/1', { replace: true });
        }

        if (activeTab === 'analysis' && subId && hiddenAnalysisIds.has(subId)) {
            navigate('/interests/analysis/1', { replace: true });
        }
    }, [activeTab, subId, navigate]);

    const [stateData, setStateData] = useState<StateInfo[]>([]);
    const [stravaActivities, setStravaActivities] = useState<StravaActivity[]>([]);
    const [loadingStrava, setLoadingStrava] = useState(false);
    const [currentMonthName, setCurrentMonthName] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 5;

    const [isAdminUser, setIsAdminUser] = useState(false);
    const [isWorkoutScreenshotDragging, setIsWorkoutScreenshotDragging] = useState(false);
    const [workoutScreenshotDraft, setWorkoutScreenshotDraft] = useState<WorkoutScreenshotDraft | null>(null);
    const [workoutScreenshotLoading, setWorkoutScreenshotLoading] = useState(false);
    const [workoutScreenshotSaving, setWorkoutScreenshotSaving] = useState(false);
    const [workoutScreenshotError, setWorkoutScreenshotError] = useState('');

    const [currentCalendarDate, setCurrentCalendarDate] = useState(() => {
        const d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), 1);
    });

    const todayDate = useMemo(() => new Date(), []);
    const maxPastDate = useMemo(() => new Date(todayDate.getFullYear(), todayDate.getMonth() - 11, 1), [todayDate]);
    const maxFutureDate = useMemo(() => new Date(todayDate.getFullYear(), todayDate.getMonth(), 1), [todayDate]);

    const handlePrevMonth = () => {
        if (currentCalendarDate > maxPastDate) {
            setCurrentCalendarDate(prev => {
                const newDate = new Date(prev);
                newDate.setMonth(newDate.getMonth() - 1);
                return newDate;
            });
        }
    };

    const handleNextMonth = () => {
        if (currentCalendarDate < maxFutureDate) {
            setCurrentCalendarDate(prev => {
                const newDate = new Date(prev);
                newDate.setMonth(newDate.getMonth() + 1);
                return newDate;
            });
        }
    };

    useEffect(() => {
        const fetchAdminRole = async () => {
            try {
                const stored = getStoredUserProfile<any>();
                if (!stored) {
                    setIsAdminUser(false);
                    setAdminCheckLoading(false);
                    return;
                }

                const email = stored?.email;
                if (!email) {
                    setIsAdminUser(false);
                    setAdminCheckLoading(false);
                    return;
                }

                const roleData = await fetchMemberRole(email);
                setIsAdminUser(String(roleData?.role || '').toUpperCase() === 'ADMIN');
            } catch (error) {
                console.error('Failed to fetch admin role:', error);
                setIsAdminUser(false);
            } finally {
                setAdminCheckLoading(false);
            }
        };

        fetchAdminRole();
        const unsubscribe = subscribeToUserProfileChanges(fetchAdminRole);

        return () => {
            unsubscribe();
        };
    }, [isAuthorized]);

    // Workout tab is publicly accessible to all users

    const getAdminEmail = () => {
        const stored = getStoredUserProfile<any>();
        return String(stored?.email || '');
    };

    const handleWorkoutScreenshotFile = async (file: File) => {
        if (!file.type.startsWith('image/')) {
            setWorkoutScreenshotError('Please upload an image file.');
            return;
        }

        const adminEmail = getAdminEmail();
        if (!adminEmail) {
            setWorkoutScreenshotError('Admin login is required.');
            return;
        }

        setWorkoutScreenshotLoading(true);
        setWorkoutScreenshotError('');

        try {
            const formData = new FormData();
            formData.append('image', file);
            formData.append('adminEmail', adminEmail);
            const browserTimeZone = getBrowserTimeZone();
            if (browserTimeZone) {
                formData.append('timezone', browserTimeZone);
            }

            const response = await fetch(`${API_URL}/api/workouts/screenshot/ocr`, {
                method: 'POST',
                body: formData
            });
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.details || data.error || 'Failed to read screenshot');
            }

            const parsed = data.parsed || {};
            setWorkoutScreenshotDraft({
                name: parsed.name || 'Workout',
                sport_type: parsed.sport_type || 'Run',
                distanceValue: parsed.distance_value
                    ? String(Number(parsed.distance_value).toFixed(2))
                    : parsed.distance
                        ? String((Number(parsed.distance) / (parsed.distance_unit === 'mi' ? 1609.344 : 1000)).toFixed(2))
                        : '',
                distanceUnit: parsed.distance_unit === 'mi' ? 'mi' : 'km',
                movingTimeText: parsed.moving_time ? formatDurationText(Number(parsed.moving_time)) : '',
                startDateLocal: toDateTimeLocalInput(parsed.start_date),
                totalElevationGain: parsed.total_elevation_gain ? String(parsed.total_elevation_gain) : '0',
                location_text: parsed.location_text || '',
                device_text: parsed.device_text || '',
                average_pace_text: parsed.average_pace_text || '',
                source_timezone: parsed.source_timezone || data.sourceTimezone || browserTimeZone || '',
                ocr_text: data.ocrText || parsed.ocr_text || ''
            });
        } catch (error) {
            setWorkoutScreenshotError(error instanceof Error ? error.message : 'Failed to read screenshot');
        } finally {
            setWorkoutScreenshotLoading(false);
            setIsWorkoutScreenshotDragging(false);
        }
    };

    const handleEditActivity = (activity: StravaActivity) => {
        const distanceUnit = activity.distance_unit || 'km';
        const distanceValue = distanceUnit === 'mi'
            ? (activity.distance / 1609.344).toFixed(2)
            : (activity.distance / 1000).toFixed(2);

        setWorkoutScreenshotDraft({
            editingActivityId: activity.activity_id || activity.id,
            name: activity.name || '',
            sport_type: activity.sport_type || activity.type || 'Workout',
            distanceValue: distanceValue,
            distanceUnit: distanceUnit,
            movingTimeText: formatDurationText(activity.moving_time || 0),
            startDateLocal: toDateTimeLocalInput(activity.start_date_local || activity.start_date),
            totalElevationGain: String(Math.round(activity.total_elevation_gain || 0)),
            location_text: activity.location_text || '',
            device_text: activity.device_text || '',
            average_pace_text: activity.average_pace_text || '',
            source_timezone: activity.source_timezone || '',
            ocr_text: activity.ocr_text || ''
        });
        setWorkoutScreenshotError('');

        // Smooth scroll to the workout form
        setTimeout(() => {
            const formElement = document.getElementById('workout-screenshot-form');
            if (formElement) {
                formElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 50);
    };

    const handleDeleteActivity = async (activity: StravaActivity) => {
        const targetId = activity.activity_id || activity.id;
        const displayName = activity.name || 'this workout';
        if (!window.confirm(`Are you sure you want to delete "${displayName}"?`)) {
            return;
        }

        const adminEmail = getAdminEmail();
        if (!adminEmail) {
            alert('Admin login is required.');
            return;
        }

        try {
            const response = await fetch(`${API_URL}/api/workouts/${targetId}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ adminEmail })
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.details || data.error || 'Failed to delete workout');
            }

            setStravaActivities(prev => prev.filter(a => (a.activity_id || a.id) !== targetId));
            if (workoutScreenshotDraft?.editingActivityId === targetId) {
                setWorkoutScreenshotDraft(null);
            }
        } catch (error) {
            console.error('Failed to delete workout:', error);
            alert(error instanceof Error ? error.message : 'Failed to delete workout');
        }
    };

    const handleWorkoutScreenshotSave = async () => {
        if (!workoutScreenshotDraft) return;

        const adminEmail = getAdminEmail();
        const distanceUnit = workoutScreenshotDraft.distanceUnit;
        const distanceMeters = Math.round(Number(workoutScreenshotDraft.distanceValue) * (distanceUnit === 'mi' ? 1609.344 : 1000));
        const movingTimeSeconds = parseDurationText(workoutScreenshotDraft.movingTimeText);
        const startDate = fromDateTimeLocalInput(workoutScreenshotDraft.startDateLocal);

        if (!distanceMeters || !movingTimeSeconds || !startDate) {
            setWorkoutScreenshotError('Distance, time, and date are required.');
            return;
        }

        setWorkoutScreenshotSaving(true);
        setWorkoutScreenshotError('');

        try {
            const isEditing = Boolean(workoutScreenshotDraft.editingActivityId);
            const url = isEditing
                ? `${API_URL}/api/workouts/${workoutScreenshotDraft.editingActivityId}`
                : `${API_URL}/api/workouts/screenshot`;
            const method = isEditing ? 'PUT' : 'POST';

            const response = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    adminEmail,
                    workout: {
                        name: workoutScreenshotDraft.name,
                        sport_type: workoutScreenshotDraft.sport_type,
                        type: workoutScreenshotDraft.sport_type,
                        distance: distanceMeters,
                        distance_unit: distanceUnit,
                        moving_time: movingTimeSeconds,
                        elapsed_time: movingTimeSeconds,
                        total_elevation_gain: Number(workoutScreenshotDraft.totalElevationGain || 0),
                        start_date: startDate,
                        start_date_local: startDate,
                        location_text: workoutScreenshotDraft.location_text,
                        device_text: workoutScreenshotDraft.device_text,
                        average_pace_text: workoutScreenshotDraft.average_pace_text,
                        source_timezone: workoutScreenshotDraft.source_timezone,
                        ocr_text: workoutScreenshotDraft.ocr_text
                    }
                })
            });
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.details || data.error || 'Failed to save workout');
            }

            const savedActivity = {
                ...data.workout,
                id: data.workout.activity_id || data.workout.id
            };

            if (isEditing) {
                const targetId = workoutScreenshotDraft.editingActivityId;
                setStravaActivities(prev => prev.map(a => ((a.activity_id || a.id) === targetId ? savedActivity : a))
                    .sort((a: any, b: any) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime()));
            } else {
                setStravaActivities(prev => [savedActivity, ...prev]
                    .sort((a: any, b: any) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime()));
            }
            setWorkoutScreenshotDraft(null);
        } catch (error) {
            setWorkoutScreenshotError(error instanceof Error ? error.message : 'Failed to save workout');
        } finally {
            setWorkoutScreenshotSaving(false);
        }
    };


    useEffect(() => {
        const fetchStates = async () => {
            try {
                const response = await fetch(`${API_URL}/api/travel/states`);
                if (response.ok) {
                    const data = await response.json();
                    // alert("It's frontend:::::::::::::::: DEBUG " + JSON.stringify(data, null, 2));
                    setStateData(data);
                }
            } catch (error) {
                console.error('Failed to fetch state data:', error);
            }
        };

        const loadStravaActivities = async () => {
            setLoadingStrava(true);
            try {
                // Try fetching from database first
                const response = await fetch(`${API_URL}/api/workouts`);
                if (response.ok) {
                    const data = await response.json();
                    // Map DB activity_id to id for frontend compatibility and sort by date (newest first)
                    const activities = data
                        .map((activity: any) => ({
                            ...activity,
                            id: activity.activity_id || activity.id
                        }))
                        .sort((a: any, b: any) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());
                    setStravaActivities(activities);
                    console.log(`[WORKOUT] Loaded ${activities.length} activities from DB`);
                } else {
                    // Fallback to localStorage if API fails
                    console.warn('Failed to fetch from DB, checking localStorage');
                    if (typeof window !== 'undefined' && window.localStorage) {
                        const storedActivities = localStorage.getItem('strava_activities');
                        if (storedActivities) {
                            setStravaActivities(JSON.parse(storedActivities));
                        }
                    }
                }
            } catch (error) {
                console.error('Failed to load Strava activities:', error);
                // Fallback to localStorage
                if (typeof window !== 'undefined' && window.localStorage) {
                    const storedActivities = localStorage.getItem('strava_activities');
                    if (storedActivities) {
                        setStravaActivities(JSON.parse(storedActivities));
                    }
                }
            } finally {
                setLoadingStrava(false);
            }
        };

        if (activeTab === 'travel' || activeTab === 'art') {
            fetchStates();
        } else if (activeTab === 'workout') {
            loadStravaActivities();
        }
    }, [activeTab]);

    // test for fetching data from backend
    // useEffect(() => {
    //     if (activeTab === 'travel' && stateData.length > 0) {
    //         const stayedStates = stateData.filter(s => s.status === 'STAYED');
    //         // alert("It's here " + JSON.stringify(stayedStates, null, 2));
    //         // const fipsCodes = stayedStates.map(s => s.fips_code).filter(Boolean);
    //         // if (fipsCodes.length > 0) {
    //         //     alert(`FIPS codes for 'STAYED' states: ${fipsCodes.join(', ')}`);
    //         // } else {
    //         //     alert("No 'STAYED' states found in the data.");
    //         // }
    //     }
    // }, [stateData, activeTab]);

    // Calculate monthly stats
    const monthlyStats = calculateMonthlyStats(stravaActivities, currentCalendarDate);
    const workoutDays = getWorkoutDays(stravaActivities, currentCalendarDate);
    const calendarDays = generateCalendarDays(currentCalendarDate);
    const isCurrentMonth = currentCalendarDate.getMonth() === todayDate.getMonth() && currentCalendarDate.getFullYear() === todayDate.getFullYear();
    const todayDay = isCurrentMonth ? todayDate.getDate() : -1;

    const chartData = [
        { name: 'Walk', distance: monthlyStats.walk.distance, fill: 'url(#walkGradient)' },
        { name: 'Run', distance: monthlyStats.run.distance, fill: 'url(#runGradient)' },
        { name: 'Bike', distance: monthlyStats.bike.distance, fill: 'url(#bikeGradient)' }
    ];

    const monthlyDistanceData = useMemo(() => {
        return Array.from({ length: 12 }, (_, index) => {
            const monthDate = new Date(todayDate.getFullYear(), todayDate.getMonth() - (11 - index), 1);
            const year = monthDate.getFullYear();
            const month = monthDate.getMonth();
            const totals = { walk: 0, run: 0, bike: 0 };

            stravaActivities.forEach((activity) => {
                const activityDate = new Date(activity.start_date);
                if (activityDate.getFullYear() !== year || activityDate.getMonth() !== month) return;

                const sportType = String(activity.sport_type || activity.type || '').toLowerCase();
                if (sportType.includes('walk')) {
                    totals.walk += Number(activity.distance || 0) / 1000;
                } else if (sportType.includes('run')) {
                    totals.run += Number(activity.distance || 0) / 1000;
                } else if (isRideActivity(sportType)) {
                    totals.bike += Number(activity.distance || 0) / 1000;
                }
            });

            return {
                month: monthDate.toLocaleDateString('en-US', { month: 'short' }),
                walk: Number(totals.walk.toFixed(2)),
                run: Number(totals.run.toFixed(2)),
                bike: Number(totals.bike.toFixed(2))
            };
        });
    }, [stravaActivities, todayDate]);

    // Pagination logic
    const totalPages = Math.ceil(stravaActivities.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const currentActivities = stravaActivities.slice(startIndex, endIndex);

    const workoutColumns = useMemo<DataTableColumn<StravaActivity>[]>(() => {
        const columns: DataTableColumn<StravaActivity>[] = [
            {
                key: 'date',
                header: 'Date',
                render: (activity) => new Date(activity.start_date).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                })
            },
            {
                key: 'activityName',
                header: 'Activity Name',
                className: 'font-medium text-slate-900',
                render: (activity) => activity.name
            },
            {
                key: 'type',
                header: 'Type',
                render: (activity) => (
                    activity.sport_type.toLowerCase() === 'walk' ? (
                        <PersonStanding size={24} className="text-[#FFCC80]" />
                    ) : isRideActivity(activity.sport_type) ? (
                        <Bike size={24} className="text-[#FF7700]" />
                    ) : activity.sport_type.toLowerCase() === 'run' || activity.sport_type.toLowerCase() === 'running' ? (
                        <Footprints size={24} className="text-[#FFA300]" />
                    ) : (
                        <span className="text-xs text-gray-600">{activity.sport_type}</span>
                    )
                )
            },
            {
                key: 'distance',
                header: 'Distance',
                render: (activity) => `${(activity.distance / 1000).toFixed(2)} km`
            },
            {
                key: 'time',
                header: 'Time',
                render: (activity) => `${Math.floor(activity.moving_time / 3600)}h ${Math.floor((activity.moving_time % 3600) / 60)}m`
            },
            {
                key: 'elevation',
                header: 'Elevation',
                render: (activity) => `${activity.total_elevation_gain.toFixed(0)} m`
            },
            {
                key: 'avgPace',
                header: 'Avg Pace',
                render: (activity) => formatPacePerKm(activity.distance, activity.moving_time)
            }
        ];

        if (isAuthorized && isAdminUser) {
            columns.push({
                key: 'actions',
                header: 'Actions',
                className: 'text-right',
                render: (activity) => (
                    <div className="flex items-center justify-end gap-2">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleEditActivity(activity);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-orange-600 bg-orange-50 hover:bg-orange-100 rounded-lg transition-colors border border-orange-200"
                            title="Edit activity"
                        >
                            <Pencil size={13} />
                            Edit
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteActivity(activity);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors border border-red-200"
                            title="Delete activity"
                        >
                            <Trash2 size={13} />
                            Delete
                        </button>
                    </div>
                )
            });
        }

        return columns;
    }, [isAuthorized, isAdminUser]);

    const handleNextPage = () => {
        if (currentPage < totalPages) {
            setCurrentPage(currentPage + 1);
        }
    };

    const handlePrevPage = () => {
        if (currentPage > 1) {
            setCurrentPage(currentPage - 1);
        }
    };

    // Removed unused mapHandler and statesCustomConfig

    // Removed unused tooltip handlers

    const interestTabs = [
        { id: 'analysis', label: 'Analysis', icon: BarChart3 },
        { id: 'art', label: 'Art', icon: Palette },
        { id: 'workout', label: 'Workout', icon: Dumbbell },
        { id: 'travel', label: 'Travel', icon: Plane }
    ];

    if (adminCheckLoading) {
        return (
            <div className="flex flex-col h-screen bg-white items-center justify-center">
                <p className="text-slate-500">Loading...</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-screen bg-white overflow-hidden">
            {/* Fixed Header Section */}
            <PageHeader
                title="Topics"
                tabs={interestTabs}
                activeTab={activeTab}
                onTabChange={(id) => navigate(`/interests/${id}`)}
                activeColor="border-[#FFA300] text-[#FFA300]"
            />

            {/* Scrollable Content Area */}
            <div className="flex-1 overflow-y-auto scrollbar-hide px-6 pb-20">
                <div className="max-w-7xl mx-auto">
                    {activeTab === 'travel' && (
                        <div className="animate-fadeIn space-y-8">
                            <div className="flex justify-between items-center">
                                <div>
                                    <h3 className="text-2xl font-bold text-slate-900 mb-2">Travel Map</h3>
                                    <p className="text-slate-500 text-lg">Conquer the map, one color at a time</p>
                                </div>
                            </div>

                            <div className="w-full flex flex-col md:flex-row items-start justify-center bg-slate-50 rounded-2xl border border-slate-100 p-8 overflow-hidden relative gap-8">
                                <div className="flex-1 w-full max-w-4xl h-[600px]">
                                    <ComposableMap projection="geoAlbersUsa">
                                        <Geographies geography={geoUrl}>
                                            {({ geographies }) => {
                                                if (!geographies) return null;
                                                return (
                                                    <>
                                                        {geographies.map(geo => {
                                                            const stateInfo = stateData.find(s => s.fips_code === geo.id);
                                                            let fillColor = "#FFFFFF";
                                                            if (stateInfo?.status === 'STAYED') fillColor = "#FFA300";
                                                            else if (stateInfo?.status === 'VISITED') fillColor = "#FFCC80";

                                                            return (
                                                                <Geography
                                                                    key={geo.rsmKey}
                                                                    geography={geo}
                                                                    fill={fillColor}
                                                                    stroke="#CBD5E1"
                                                                    strokeWidth={0.5}
                                                                    style={{
                                                                        default: { outline: "none" },
                                                                        hover: { outline: "none" },
                                                                        pressed: { outline: "none" }
                                                                    }}
                                                                />
                                                            );
                                                        })}
                                                        {geographies.map(geo => {
                                                            const stateInfo = stateData.find(s => s.fips_code === geo.id);
                                                            const cur = stateInfo?.code;
                                                            if (!cur) return null;

                                                            const centroid = geoCentroid(geo);
                                                            const smallStates = ["RI", "DE", "VT", "NH", "MA", "CT", "NJ", "MD", "DC"];

                                                            // Offsets for small states (approximate)
                                                            const offsets: { [key: string]: [number, number] } = {
                                                                "RI": [30, 0], "DE": [30, 0], "VT": [-10, -40], "NH": [20, 0],
                                                                "MA": [30, -5], "CT": [30, 10], "NJ": [30, 0], "MD": [30, 10], "DC": [30, 20]
                                                            };

                                                            if (smallStates.includes(cur)) {
                                                                return (
                                                                    <Annotation
                                                                        key={geo.rsmKey + "-anno"}
                                                                        subject={centroid}
                                                                        dx={offsets[cur][0]}
                                                                        dy={offsets[cur][1]}
                                                                        connectorProps={{
                                                                            stroke: "#64748B",
                                                                            strokeWidth: 1,
                                                                            strokeLinecap: "round"
                                                                        }}
                                                                    >
                                                                        <text x="4" fontSize={10} alignmentBaseline="middle" fill="#64748B" fontWeight="500">
                                                                            {cur}
                                                                        </text>
                                                                    </Annotation>
                                                                );
                                                            } else {
                                                                return (
                                                                    <Marker key={geo.rsmKey + "-marker"} coordinates={centroid}>
                                                                        <text y="2" fontSize={10} textAnchor="middle" fill="#64748B" fontWeight="500">
                                                                            {cur}
                                                                        </text>
                                                                    </Marker>
                                                                );
                                                            }
                                                        })}
                                                    </>
                                                );
                                            }}
                                        </Geographies>
                                    </ComposableMap>
                                </div>

                                {/* Legend - Right Side */}
                                <div className="flex flex-col gap-4 min-w-[120px] pt-8">
                                    <div className="flex items-center gap-3">
                                        <div className="w-4 h-4 rounded-full bg-[#FFA300] border border-slate-200"></div>
                                        <span className="text-slate-600 font-medium">Stayed</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <div className="w-4 h-4 rounded-full bg-[#FFCC80] border border-slate-200"></div>
                                        <span className="text-slate-600 font-medium">Visited</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'workout' && (
                        <div className="animate-fadeIn space-y-8">
                            <div className="flex justify-between items-center">
                                <div>
                                    <h3 className="text-2xl font-bold text-slate-900 mb-2">Workout Activities</h3>
                                    <p className="text-slate-500 text-lg">My workout activities</p>
                                </div>
                            </div>

                            {isAuthorized && isAdminUser && (
                                <div className="space-y-4">
                                    <label
                                        htmlFor="workout-screenshot-upload"
                                        onDragOver={(event) => {
                                            event.preventDefault();
                                            setIsWorkoutScreenshotDragging(true);
                                        }}
                                        onDragLeave={() => setIsWorkoutScreenshotDragging(false)}
                                        onDrop={(event) => {
                                            event.preventDefault();
                                            const file = event.dataTransfer.files?.[0];
                                            if (file) {
                                                handleWorkoutScreenshotFile(file);
                                            }
                                        }}
                                        className={`block cursor-pointer rounded-xl border border-dashed p-6 transition ${
                                            isWorkoutScreenshotDragging
                                                ? 'border-orange-400 bg-orange-50'
                                                : 'border-slate-200 bg-white hover:border-orange-300 hover:bg-orange-50/50'
                                        }`}
                                    >
                                        <input
                                            id="workout-screenshot-upload"
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={(event) => {
                                                const file = event.target.files?.[0];
                                                if (file) {
                                                    handleWorkoutScreenshotFile(file);
                                                }
                                                event.currentTarget.value = '';
                                            }}
                                        />
                                        <div className="flex flex-col items-center justify-center gap-3 text-center">
                                            {workoutScreenshotLoading ? (
                                                <Loader2 size={32} className="animate-spin text-orange-500" />
                                            ) : (
                                                <UploadCloud size={32} className="text-orange-500" />
                                            )}
                                            <div>
                                                <p className="font-bold text-slate-900">
                                                    {workoutScreenshotLoading ? 'Reading screenshot...' : 'Drop workout screenshot'}
                                                </p>
                                                <p className="text-sm text-slate-500">PNG or JPG screenshot</p>
                                            </div>
                                        </div>
                                    </label>

                                    {workoutScreenshotError && (
                                        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                                            {workoutScreenshotError}
                                        </div>
                                    )}

                                    {workoutScreenshotDraft && (
                                        <div id="workout-screenshot-form" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm scroll-mt-24">
                                            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                                                <h4 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                                                    {workoutScreenshotDraft.editingActivityId ? 'Edit Workout Details' : 'Workout Draft'}
                                                </h4>
                                                {workoutScreenshotDraft.editingActivityId && (
                                                    <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-700">
                                                        Editing Mode
                                                    </span>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                                                <label className="space-y-1">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Name</span>
                                                    <input
                                                        value={workoutScreenshotDraft.name}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, name: event.target.value } : prev)}
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Type</span>
                                                    <select
                                                        value={workoutScreenshotDraft.sport_type}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, sport_type: event.target.value } : prev)}
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    >
                                                        <option value="Run">Run</option>
                                                        <option value="Walk">Walk</option>
                                                        <option value="Ride">Ride</option>
                                                        <option value="Hike">Hike</option>
                                                        <option value="Workout">Workout</option>
                                                    </select>
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Distance ({workoutScreenshotDraft.distanceUnit})</span>
                                                    <input
                                                        value={workoutScreenshotDraft.distanceValue}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, distanceValue: event.target.value } : prev)}
                                                        inputMode="decimal"
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Time</span>
                                                    <input
                                                        value={workoutScreenshotDraft.movingTimeText}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, movingTimeText: event.target.value } : prev)}
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    />
                                                </label>
                                                <label className="space-y-1 md:col-span-2">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Date</span>
                                                    <input
                                                        type="datetime-local"
                                                        value={workoutScreenshotDraft.startDateLocal}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, startDateLocal: event.target.value } : prev)}
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Elevation m</span>
                                                    <input
                                                        value={workoutScreenshotDraft.totalElevationGain}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, totalElevationGain: event.target.value } : prev)}
                                                        inputMode="decimal"
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Location</span>
                                                    <input
                                                        value={workoutScreenshotDraft.location_text}
                                                        onChange={(event) => setWorkoutScreenshotDraft(prev => prev ? { ...prev, location_text: event.target.value } : prev)}
                                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none"
                                                    />
                                                </label>
                                            </div>
                                            <div className="mt-4 flex justify-end gap-3">
                                                <button
                                                    type="button"
                                                    onClick={() => setWorkoutScreenshotDraft(null)}
                                                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={handleWorkoutScreenshotSave}
                                                    disabled={workoutScreenshotSaving}
                                                    className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
                                                >
                                                    {workoutScreenshotSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                                    Save
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                                <div className="mb-4 flex items-center justify-between gap-4">
                                    <div>
                                        <h4 className="text-lg font-bold text-slate-900">Distance over the last 12 months</h4>
                                        <p className="text-sm text-slate-500">Monthly walking, running, and biking distance (km)</p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-4 text-sm font-medium text-slate-600">
                                        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#FFCC80]" />Walk</span>
                                        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#FFA300]" />Run</span>
                                        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#FF7700]" />Bike</span>
                                    </div>
                                </div>
                                <ResponsiveContainer width="100%" height={234}>
                                    <LineChart data={monthlyDistanceData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                        <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 12 }} />
                                        <YAxis tick={{ fill: '#64748b', fontSize: 12 }} width={42} />
                                        <Tooltip formatter={(value: number, name: string) => [formatDistanceKm(value), name || 'Distance']} />
                                        <Line type="monotone" dataKey="walk" name="Walk" stroke="#FFCC80" strokeWidth={3} dot={{ r: 4, fill: '#FFCC80' }} activeDot={{ r: 6 }} />
                                        <Line type="monotone" dataKey="run" name="Run" stroke="#FFA300" strokeWidth={3} dot={{ r: 4, fill: '#FFA300' }} activeDot={{ r: 6 }} />
                                        <Line type="monotone" dataKey="bike" name="Bike" stroke="#FF7700" strokeWidth={3} dot={{ r: 4, fill: '#FF7700' }} activeDot={{ r: 6 }} />
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>

                            {loadingStrava ? (
                                <div className="p-12 text-center text-slate-400 bg-slate-50 rounded-2xl border border-slate-100">
                                    <Dumbbell size={48} className="mx-auto mb-4 opacity-50 animate-pulse" />
                                    <p>Loading activities...</p>
                                </div>
                            ) : stravaActivities.length > 0 ? (
                                <>
                                    {/* Statistics Section */}
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                                        {/* Bar Chart - Monthly Distance */}
                                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                                            <h4 className="text-lg font-bold text-slate-900 mb-4">
                                                Distance in {currentCalendarDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })} (km)
                                            </h4>
                                            <ResponsiveContainer width="100%" height={250}>
                                                <BarChart data={chartData}>
                                                    <defs>
                                                        <linearGradient id="walkGradient" x1="0" y1="0" x2="0" y2="1">
                                                            <stop offset="0%" stopColor="#FFCC80" stopOpacity={1} />
                                                            <stop offset="100%" stopColor="#FFB84D" stopOpacity={1} />
                                                        </linearGradient>
                                                        <linearGradient id="runGradient" x1="0" y1="0" x2="0" y2="1">
                                                            <stop offset="0%" stopColor="#FFA300" stopOpacity={1} />
                                                            <stop offset="100%" stopColor="#FF8C00" stopOpacity={1} />
                                                        </linearGradient>
                                                        <linearGradient id="bikeGradient" x1="0" y1="0" x2="0" y2="1">
                                                            <stop offset="0%" stopColor="#FF8C00" stopOpacity={1} />
                                                            <stop offset="100%" stopColor="#FF7700" stopOpacity={1} />
                                                        </linearGradient>
                                                    </defs>
                                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                                                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                                                    <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                                                    <Tooltip
                                                        contentStyle={{ backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)' }}
                                                        formatter={(value: number, _name: string, item: any) => [formatDistanceKm(value), item?.payload?.name || 'Distance']}
                                                    />
                                                    <Bar dataKey="distance" radius={[8, 8, 0, 0]}>
                                                        {chartData.map((entry, index) => (
                                                            <Cell key={`cell-${index}`} fill={entry.fill} />
                                                        ))}
                                                    </Bar>
                                                </BarChart>
                                            </ResponsiveContainer>
                                        </div>

                                        {/* Monthly Calendar */}
                                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                                            <div className="flex items-center justify-center gap-4 mb-4">
                                                <button
                                                    onClick={handlePrevMonth}
                                                    disabled={!(currentCalendarDate > maxPastDate)}
                                                    className={`p-1 rounded-lg transition-colors ${
                                                        currentCalendarDate > maxPastDate
                                                            ? 'text-slate-600 hover:bg-slate-100'
                                                            : 'text-slate-300 cursor-not-allowed'
                                                    }`}
                                                >
                                                    <ChevronLeft size={20} />
                                                </button>
                                                <h4 className="text-lg font-bold text-slate-900 min-w-[150px] text-center">
                                                    {currentCalendarDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                                                </h4>
                                                <button
                                                    onClick={handleNextMonth}
                                                    disabled={!(currentCalendarDate < maxFutureDate)}
                                                    className={`p-1 rounded-lg transition-colors ${
                                                        currentCalendarDate < maxFutureDate
                                                            ? 'text-slate-600 hover:bg-slate-100'
                                                            : 'text-slate-300 cursor-not-allowed'
                                                    }`}
                                                >
                                                    <ChevronRight size={20} />
                                                </button>
                                            </div>
                                            <div className="grid grid-cols-7 gap-1">
                                                {/* Day headers */}
                                                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                                                    <div key={day} className="text-center text-xs font-bold text-slate-600 py-1">
                                                        {day}
                                                    </div>
                                                ))}
                                                {/* Calendar days */}
                                                {calendarDays.map((day, index) => (
                                                    <div
                                                        key={index}
                                                        className={`
                                                            aspect-square flex items-center justify-center text-sm rounded-lg
                                                            ${day === null ? '' :
                                                                workoutDays.has(day) ? 'text-white font-bold' :
                                                                    (isCurrentMonth && day > todayDay) ? 'text-slate-400' :
                                                                        'text-black'}
                                                        `}
                                                        style={
                                                            day !== null && workoutDays.has(day)
                                                                ? { background: 'linear-gradient(135deg, #FFCC80 0%, #FFA300 50%, #FF6600 100%)' }
                                                                : {}
                                                        }
                                                    >
                                                        {day}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Activity Counters */}
                                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                                            <h4 className="text-lg font-bold text-slate-900 mb-4">
                                                Activity Count ({currentCalendarDate.toLocaleDateString('en-US', { month: 'long' })})
                                            </h4>
                                            <div className="grid grid-cols-3 gap-4">
                                                {/* Walk Counter */}
                                                <div className="flex flex-col items-center">
                                                    <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#FFCC80] to-[#FFB84D] flex items-center justify-center shadow-lg">
                                                        <span className="text-2xl font-bold text-white">{monthlyStats.walk.count}</span>
                                                    </div>
                                                    <span className="text-xs font-medium text-slate-600 mt-2">Walk</span>
                                                </div>

                                                {/* Run Counter */}
                                                <div className="flex flex-col items-center">
                                                    <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#FFA300] to-[#FF8C00] flex items-center justify-center shadow-lg">
                                                        <span className="text-2xl font-bold text-white">{monthlyStats.run.count}</span>
                                                    </div>
                                                    <span className="text-xs font-medium text-slate-600 mt-2">Run</span>
                                                </div>

                                                {/* Bike Counter */}
                                                <div className="flex flex-col items-center">
                                                    <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#FF8C00] to-[#FF7700] flex items-center justify-center shadow-lg">
                                                        <span className="text-2xl font-bold text-white">{monthlyStats.bike.count}</span>
                                                    </div>
                                                    <span className="text-xs font-medium text-slate-600 mt-2">Bike</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Activity Table with Pagination */}
                                    <DataTable
                                        columns={workoutColumns}
                                        rows={currentActivities}
                                        getRowKey={(activity) => activity.id}
                                        theme="orange"
                                        minRows={itemsPerPage}
                                    />

                                    {/* Pagination Controls - Detached */}
                                    <div className="mt-8">
                                        <Pagination
                                            currentPage={currentPage}
                                            totalPages={totalPages}
                                            onPageChange={setCurrentPage}
                                            theme="orange"
                                        />
                                    </div>
                                </>
                            ) : (
                                <div className="p-12 text-center text-slate-400 bg-slate-50 rounded-2xl border border-slate-100 border-dashed">
                                    <Dumbbell size={48} className="mx-auto mb-4 opacity-50" />
                                    <p className="mb-4">No activities found</p>
                                    <p className="text-sm">
                                        {isAuthorized && isAdminUser
                                            ? 'Drop a workout screenshot to add an activity.'
                                            : 'No workout activities are available yet.'}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'art' && (
                        <div className="animate-fadeIn space-y-8">
                            <div className="flex justify-between items-center">
                                <div>
                                    <h3 className={`${artMapHeadingSize} font-bold text-slate-900 mb-2`}>Art Museums</h3>
                                    <p className="text-slate-500 text-lg flex items-center gap-1">
                                        Hover over or choose a highlighted state, then select a museum pin
                                        <svg viewBox="0 0 24 24" className="w-6 h-6 inline-block mx-0.5">
                                            <path
                                                d={artPinPath}
                                                fill="#DC2626"
                                                stroke="#FFFFFF"
                                                strokeWidth="1"
                                            />
                                        </svg>
                                        to view artworks.
                                    </p>
                                </div>
                            </div>

                            <ArtMuseumMap />
                        </div>
                    )}

                    {activeTab === 'analysis' && (
                        <div className="animate-fadeIn flex gap-6">
                            {/* Left Navigation - Similar to Tech and Bio */}
                            <div className="w-64 flex-shrink-0 space-y-3">
                                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Insights</h3>
                                <hr className="border-slate-200 my-2" />
                                <div className="space-y-3">
                                    <div
                                        onClick={() => navigate('/interests/analysis/1')}
                                        className={`
                                            group cursor-pointer transition-all duration-200
                                            bg-slate-50 px-4 py-3 rounded-lg border border-slate-200
                                            hover:bg-orange-50 hover:border-orange-200
                                            ${subId === '1' ? 'bg-orange-50 border-orange-200' : ''}
                                        `}
                                    >
                                        <p className={`
                                            text-sm font-medium text-slate-600 truncate
                                            group-hover:text-orange-600
                                            ${subId === '1' ? 'text-orange-600' : ''}
                                        `}>
                                            1. Gold Timing Model
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Right Content Area */}
                            <div className="flex-1 space-y-8">
                                {subId === '1' && (
                                    <GoldMarketWorkspace />
                                )}

                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
