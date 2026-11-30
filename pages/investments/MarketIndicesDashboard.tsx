import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend
} from 'recharts';
import { RefreshCw, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react';
import { API_URL } from '../../utils/apiConfig';
import { getOrFetchCached, invalidateCachedValue } from '../../utils/clientCache';

export type MarketType = 'kor' | 'us' | 'resources';
export type RangeOption = '1M' | '3M' | '6M' | '1Y' | '5Y';

interface HistoryPoint {
    date: string;
    close: number;
    volume?: number | null;
}

interface IndexItem {
    id: string;
    name: string;
    subtitle: string;
    symbol: string;
    unit: string;
    price?: number | null;
    change?: number;
    changePercent?: number;
    previousClose?: number | null;
    dayHigh?: number | null;
    dayLow?: number | null;
    marketState?: string;
    periodChangePercent?: number | null;
    history: HistoryPoint[];
    error?: string;
}

interface IndicesResponse {
    market: MarketType;
    range: RangeOption;
    fetchedAt: string;
    indices: IndexItem[];
}

interface MarketIndicesDashboardProps {
    market: MarketType;
    title: string;
    comparisonIds: string[];
    comparisonTitle: string;
}

const RANGES: RangeOption[] = ['1M', '3M', '6M', '1Y', '5Y'];
const CACHE_TTL_MS = 2 * 60 * 1000;

const CHART_COLORS: Record<string, string> = {
    kospi: '#6CABDD',
    kosdaq: '#1C2C5B',
    usdkrw: '#0EA5E9',
    sp500: '#6CABDD',
    nasdaq: '#1C2C5B',
    dow: '#0EA5E9',
    russell2000: '#10B981',
    vix: '#F43F5E',
    us10y: '#8B5CF6',
    gold: '#D97706',
    silver: '#64748B',
    copper: '#C2410C',
    platinum: '#0EA5E9',
    palladium: '#6366F1',
    wti: '#1C2C5B'
};

const formatNumber = (value: number | null | undefined, unit?: string): string => {
    if (value == null || Number.isNaN(value)) return '—';
    const formatted = value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
    if (unit === '%') return `${formatted}%`;
    if (unit === 'KRW') return `₩${formatted}`;
    if (unit === 'USD') return `$${formatted}`;
    return formatted;
};

const formatShortDate = (dateStr: string, range: RangeOption): string => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    if (range === '5Y') return `${parts[0].slice(2)}.${parts[1]}`;
    return `${parts[1]}/${parts[2]}`;
};

const BigIndexChartCard: React.FC<{
    item: IndexItem;
    range: RangeOption;
    accentColor: string;
}> = ({ item, range, accentColor }) => {
    const isPositive = (item.change ?? 0) >= 0;
    const periodPos = (item.periodChangePercent ?? 0) >= 0;
    const gradientId = `grad-${item.id}-${range}`;

    const { minVal, maxVal } = useMemo(() => {
        if (!item.history?.length) return { minVal: 0, maxVal: 100 };
        let min = Infinity;
        let max = -Infinity;
        for (const pt of item.history) {
            if (pt.close < min) min = pt.close;
            if (pt.close > max) max = pt.close;
        }
        const pad = (max - min) * 0.08 || max * 0.02 || 1;
        return { minVal: Number((min - pad).toFixed(2)), maxVal: Number((max + pad).toFixed(2)) };
    }, [item.history]);

    return (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 flex flex-col">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                    <div className="flex items-center gap-2">
                        <h4 className="text-xl font-bold text-slate-900">{item.name}</h4>
                        <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                            {item.symbol}
                        </span>
                    </div>
                    <p className="text-sm text-slate-500 mt-0.5">{item.subtitle}</p>
                </div>

                {!item.error && (
                    <div className="text-right">
                        <div className="text-2xl font-extrabold text-slate-900 tracking-tight">
                            {formatNumber(item.price, item.unit)}
                        </div>
                        <div className={`text-sm font-semibold flex items-center justify-end gap-1 ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {isPositive ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
                            <span>
                                {isPositive ? '+' : ''}
                                {item.change?.toFixed(2)} ({isPositive ? '+' : ''}
                                {item.changePercent?.toFixed(2)}%)
                            </span>
                        </div>
                    </div>
                )}
            </div>

            {item.error || item.history.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-14 text-slate-400 gap-2">
                    <AlertCircle size={24} />
                    <span className="text-sm">Data temporarily unavailable</span>
                </div>
            ) : (
                <>
                    <div className="w-full h-[290px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={item.history} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                <defs>
                                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={accentColor} stopOpacity={0.3} />
                                        <stop offset="95%" stopColor={accentColor} stopOpacity={0.02} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                <XAxis
                                    dataKey="date"
                                    tickFormatter={(val) => formatShortDate(val, range)}
                                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                                    tickLine={false}
                                    axisLine={{ stroke: '#e2e8f0' }}
                                    minTickGap={28}
                                />
                                <YAxis
                                    domain={[minVal, maxVal]}
                                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                                    tickLine={false}
                                    axisLine={false}
                                    width={62}
                                    tickFormatter={(val: number) =>
                                        val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val.toFixed(1)
                                    }
                                />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: '#0f172a',
                                        border: 'none',
                                        borderRadius: '12px',
                                        color: '#f8fafc',
                                        fontSize: '12px',
                                        padding: '8px 12px'
                                    }}
                                    labelStyle={{ color: '#94a3b8', marginBottom: '4px' }}
                                    formatter={(val: any) => [formatNumber(Number(val), item.unit), item.name]}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="close"
                                    stroke={accentColor}
                                    strokeWidth={2.4}
                                    fillOpacity={1}
                                    fill={`url(#${gradientId})`}
                                    isAnimationActive={false}
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex items-center gap-4">
                            <span>
                                Day:{' '}
                                <strong className="text-slate-700">
                                    {formatNumber(item.dayLow, item.unit)} – {formatNumber(item.dayHigh, item.unit)}
                                </strong>
                            </span>
                            <span>
                                Prev: <strong className="text-slate-700">{formatNumber(item.previousClose, item.unit)}</strong>
                            </span>
                        </div>
                        {item.periodChangePercent != null && (
                            <span className={`font-semibold px-2.5 py-0.5 rounded-full ${periodPos ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                                {range}: {periodPos ? '+' : ''}{item.periodChangePercent.toFixed(2)}%
                            </span>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

export const MarketIndicesDashboard: React.FC<MarketIndicesDashboardProps> = ({
    market,
    title,
    comparisonIds,
    comparisonTitle
}) => {
    const [range, setRange] = useState<RangeOption>('3M');
    const [data, setData] = useState<IndicesResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const cacheKey = `investments-indices:${market}:${range}`;

    const loadIndices = useCallback(async (force = false) => {
        if (force) {
            setRefreshing(true);
            invalidateCachedValue(cacheKey);
        } else {
            setLoading(true);
        }
        setError(null);

        try {
            const payload = await getOrFetchCached<IndicesResponse>(
                cacheKey,
                CACHE_TTL_MS,
                async () => {
                    const url = `${API_URL}/api/investments/indices?market=${market}&range=${range}${force ? '&refresh=1' : ''}`;
                    const res = await fetch(url);
                    if (!res.ok) throw new Error(`Failed to fetch indices (${res.status})`);
                    return res.json();
                }
            );
            setData(payload);
        } catch (err: any) {
            console.error('Failed to load market indices:', err);
            setError(err?.message || 'Unable to load market data.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [cacheKey, market, range]);

    useEffect(() => {
        loadIndices(false);
    }, [loadIndices]);

    const indices = data?.indices || [];

    const comparisonSeries = useMemo(() => {
        const targetItems = comparisonIds
            .map(id => indices.find(item => item.id === id))
            .filter((item): item is IndexItem => Boolean(item && item.history.length > 1));

        if (targetItems.length < 2) return { items: [], rows: [] };

        const dateMap = new Map<string, Record<string, any>>();
        const baseCloseMap = new Map<string, number>();

        for (const item of targetItems) {
            baseCloseMap.set(item.id, item.history[0].close);
            for (const pt of item.history) {
                if (!dateMap.has(pt.date)) {
                    dateMap.set(pt.date, { date: pt.date });
                }
                const base = baseCloseMap.get(item.id) || pt.close;
                const pct = base ? Number((((pt.close - base) / base) * 100).toFixed(2)) : 0;
                dateMap.get(pt.date)![item.id] = pct;
            }
        }

        const rows = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
        return { items: targetItems, rows };
    }, [comparisonIds, indices]);

    return (
        <div className="py-4 space-y-5">
            {/* Compact Top Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-3">
                    <h3 className="text-xl font-bold text-slate-900">{title}</h3>
                    {data?.fetchedAt && (
                        <span className="text-xs text-slate-400">
                            Updated {data.fetchedAt}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <div className="inline-flex items-center bg-slate-100 rounded-xl p-1">
                        {RANGES.map((r) => (
                            <button
                                key={r}
                                onClick={() => setRange(r)}
                                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                                    range === r
                                        ? 'bg-[#6CABDD] text-white shadow-sm'
                                        : 'text-slate-500 hover:text-slate-800'
                                }`}
                            >
                                {r}
                            </button>
                        ))}
                    </div>

                    <button
                        onClick={() => loadIndices(true)}
                        disabled={refreshing || loading}
                        className="inline-flex items-center justify-center p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-300 transition-colors disabled:opacity-50"
                        title="Refresh"
                        aria-label="Refresh"
                    >
                        <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* Error State */}
            {error && !loading && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5 text-sm">
                        <AlertCircle size={18} />
                        <span>{error}</span>
                    </div>
                    <button
                        onClick={() => loadIndices(true)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* Loading Skeleton */}
            {loading && !data ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-pulse">
                    {Array.from({ length: market === 'kor' ? 2 : 4 }).map((_, idx) => (
                        <div key={idx} className="h-[380px] rounded-2xl bg-slate-100 border border-slate-200/60" />
                    ))}
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {indices.map((item, idx) => (
                            <div
                                key={item.id}
                                className={indices.length % 2 === 1 && idx === indices.length - 1 ? 'lg:col-span-2' : ''}
                            >
                                <BigIndexChartCard
                                    item={item}
                                    range={range}
                                    accentColor={CHART_COLORS[item.id] || '#6CABDD'}
                                />
                            </div>
                        ))}
                    </div>

                    {/* Normalized Relative Performance Comparison Chart */}
                    {comparisonSeries.rows.length > 0 && (
                        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
                            <div className="mb-4">
                                <h4 className="text-lg font-bold text-slate-900">{comparisonTitle}</h4>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Relative percentage change normalized to 0% at the start of the selected {range} period
                                </p>
                            </div>

                            <div className="w-full h-[320px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={comparisonSeries.rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                        <XAxis
                                            dataKey="date"
                                            tickFormatter={(val) => formatShortDate(val, range)}
                                            tick={{ fontSize: 11, fill: '#94a3b8' }}
                                            tickLine={false}
                                            axisLine={{ stroke: '#e2e8f0' }}
                                            minTickGap={28}
                                        />
                                        <YAxis
                                            tick={{ fontSize: 11, fill: '#94a3b8' }}
                                            tickLine={false}
                                            axisLine={false}
                                            width={56}
                                            tickFormatter={(val: number) => `${val > 0 ? '+' : ''}${val.toFixed(1)}%`}
                                        />
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: '#0f172a',
                                                border: 'none',
                                                borderRadius: '12px',
                                                color: '#f8fafc',
                                                fontSize: '12px',
                                                padding: '8px 12px'
                                            }}
                                            labelStyle={{ color: '#94a3b8', marginBottom: '4px' }}
                                            formatter={(val: any, name: any) => [
                                                `${Number(val) > 0 ? '+' : ''}${Number(val).toFixed(2)}%`,
                                                name
                                            ]}
                                        />
                                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                                        {comparisonSeries.items.map((item) => (
                                            <Line
                                                key={item.id}
                                                type="monotone"
                                                dataKey={item.id}
                                                name={item.name}
                                                stroke={CHART_COLORS[item.id] || '#6CABDD'}
                                                strokeWidth={2.4}
                                                dot={false}
                                                connectNulls
                                                isAnimationActive={false}
                                            />
                                        ))}
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};
