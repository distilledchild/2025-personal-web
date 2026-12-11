import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ArtMuseum, Artwork, fetchMuseumArtworks } from '../utils/artGallery';

const INITIAL_BATCH_SIZE = 16;
const LOAD_MORE_BATCH_SIZE = 16;
const MAX_CONCURRENT_LOADS = 6;
const COLUMN_COUNT = 4;
const refreshReuseMs = 3_000;
const EMPTY_IMAGE_DATA_URL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
type GalleryList = { status: 'loading' | 'error' } | { status: 'ready'; artworks: Artwork[] };

function GalleryDialog({ labelId, onClose, children }: {
    labelId: string;
    onClose: () => void;
    children: (close: () => void) => React.ReactNode;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (!dialog.open) {
            dialog.showModal();
        }
        dialog.focus({ preventScroll: true });
        return () => {
            if (dialog.open) dialog.close();
        };
    }, []);

    const close = () => {
        dialogRef.current?.close();
        onClose();
    };
    return (
        <dialog
            ref={dialogRef}
            tabIndex={-1}
            aria-labelledby={labelId}
            className="art-gallery-dialog fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-4 outline-none focus:outline-none focus-visible:outline-none"
            onClick={event => { if (event.target === event.currentTarget) close(); }}
            onCancel={event => { event.preventDefault(); close(); }}
        >
            {children(close)}
        </dialog>
    );
}

const ArtworkImage: React.FC<{
    artwork: Artwork;
    label: string;
    shouldLoad: boolean;
    preview?: boolean;
    open?: () => void;
    refresh: (artwork: Artwork) => Promise<Artwork | null>;
    onSettled?: (id: string) => void;
}> = ({ artwork, label, shouldLoad, preview, open, refresh, onSettled }) => {
    const [image, setImage] = useState<{
        source: Artwork;
        status: 'loading' | 'loaded' | 'recovering' | 'error';
        attempt: number;
    }>(() => ({
        source: artwork,
        status: artwork.url ? 'loading' : 'error',
        attempt: 0
    }));
    const imgRef = useRef<HTMLImageElement>(null);
    const repeated = useRef(false);
    const refreshed = useRef(false);
    const retryTimer = useRef<number | undefined>(undefined);
    const requestId = useRef(0);
    const cancelTokenRef = useRef(0);
    const cancelledRef = useRef(false);
    const unmountedRef = useRef(false);
    const onSettledRef = useRef(onSettled);
    onSettledRef.current = onSettled;

    useEffect(() => {
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            window.clearTimeout(retryTimer.current);
            requestId.current++;
        };
    }, []);

    useEffect(() => {
        if (image.status === 'loaded' || image.status === 'error') {
            onSettledRef.current?.(artwork.id);
        }
    }, [image.status, artwork.id]);

    const showImage = shouldLoad && Boolean(image.source.url) && (image.status === 'loaded' || image.status === 'loading');
    const activeSrc = showImage ? image.source.url : null;

    useLayoutEffect(() => {
        const img = imgRef.current;
        if (!img || !activeSrc) return;
        cancelTokenRef.current++;
        cancelledRef.current = false;

        if (img.complete && img.naturalWidth > 0) {
            setImage(prev => (prev.status === 'loaded' ? prev : { ...prev, status: 'loaded' }));
        }

        return () => {
            const cleanupToken = ++cancelTokenRef.current;
            cancelledRef.current = true;
            queueMicrotask(() => {
                // Skip cancellation if React StrictMode synchronously remounted this effect.
                if (cancelTokenRef.current !== cleanupToken) return;
                if (!img.complete) {
                    img.src = EMPTY_IMAGE_DATA_URL;
                    img.removeAttribute('src');
                }
            });
        };
    }, [activeSrc, image.attempt]);

    const reload = async (renew: boolean, currentSource: Artwork) => {
        const attemptId = ++requestId.current;
        setImage(prev => ({ ...prev, status: 'recovering' }));
        const source = renew ? await refresh(currentSource) : currentSource;
        if (unmountedRef.current || requestId.current !== attemptId) return;

        setImage(prev => ({
            source: source ?? prev.source,
            status: source?.url ? 'loading' : 'error',
            attempt: prev.attempt + 1
        }));
    };

    const handleLoad = () => {
        if (unmountedRef.current || cancelledRef.current) return;
        setImage(prev => (prev.status === 'loaded' ? prev : { ...prev, status: 'loaded' }));
    };

    const handleError = () => {
        if (unmountedRef.current || cancelledRef.current) return;
        const currentSource = image.source;
        const aboutToExpire = currentSource.expiresAt !== null && currentSource.expiresAt - Date.now() < 30_000;
        if (!aboutToExpire && !repeated.current && !refreshed.current) {
            repeated.current = true;
            setImage(prev => ({ ...prev, status: 'recovering' }));
            retryTimer.current = window.setTimeout(() => { void reload(false, currentSource); }, 400);
        } else if (!refreshed.current) {
            refreshed.current = true;
            void reload(true, currentSource);
        } else {
            setImage(prev => ({ ...prev, status: 'error' }));
        }
    };

    const loaded = image.status === 'loaded';
    const imageElement = activeSrc && (
        <img
            ref={imgRef}
            key={image.attempt}
            src={activeSrc}
            alt={label}
            loading="eager"
            decoding="async"
            {...(preview ? { fetchPriority: 'high' as const } : {})}
            onLoad={handleLoad}
            onError={handleError}
            className={preview
                ? 'h-full w-full object-contain'
                : 'block w-full h-auto object-cover'}
        />
    );

    if (preview) {
        return (
            <div className="art-preview-image relative h-[75vh] w-[80vw] overflow-hidden rounded-xl">
                {imageElement}

                {image.status === 'error' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-2 text-center text-sm text-white">
                        <span role="status">{label} could not load.</span>
                        <button
                            type="button"
                            className="rounded-md bg-white px-3 py-1.5 font-medium text-slate-900 shadow-sm outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                            aria-label={`Retry ${label}`}
                            onMouseDown={event => event.preventDefault()}
                            onClick={() => {
                                refreshed.current = true;
                                void reload(true, image.source);
                            }}
                        >
                            Retry
                        </button>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div
            className={loaded
                ? 'rounded-xl overflow-hidden shadow-md hover:shadow-xl transition-all duration-300'
                : 'rounded-xl overflow-hidden'}
        >
            {open && image.status !== 'error' ? (
                <button
                    type="button"
                    className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500"
                    aria-label={`View ${label}`}
                    onMouseDown={event => event.preventDefault()}
                    onClick={open}
                >
                    {imageElement}
                </button>
            ) : imageElement}

            {image.status === 'error' && (
                <div className="flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-slate-700">
                    <span role="status">{label} could not load.</span>
                    <button
                        type="button"
                        className="rounded-md bg-white px-3 py-1.5 font-medium text-slate-900 shadow-sm outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        aria-label={`Retry ${label}`}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => {
                            refreshed.current = true;
                            void reload(true, image.source);
                        }}
                    >
                        Retry
                    </button>
                </div>
            )}
        </div>
    );
};

export const ArtMuseumGallery: React.FC<{ museum: ArtMuseum; onClose: () => void }> = ({ museum, onClose }) => {
    const [list, setList] = useState<GalleryList>({ status: 'loading' });
    const [listAttempt, setListAttempt] = useState(0);
    const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH_SIZE);
    const [settledIds, setSettledIds] = useState<Set<string>>(() => new Set());
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const moreRef = useRef<HTMLDivElement>(null);
    const refreshRequest = useRef<Promise<Map<string, Artwork> | null> | null>(null);
    const refreshController = useRef<AbortController | null>(null);
    const refreshedArtworks = useRef<Map<string, Artwork>>(new Map());
    const refreshedAt = useRef(0);
    const artworks = list.status === 'ready' ? list.artworks : [];
    const visibleArtworks = useMemo(() => artworks.slice(0, visibleCount), [artworks, visibleCount]);
    const hasMore = visibleCount < artworks.length;
    const selectedIndex = artworks.findIndex(artwork => artwork.id === selectedId);
    const selectedArtwork = artworks[selectedIndex];

    const markSettled = useCallback((id: string) => {
        setSettledIds(prev => {
            if (prev.has(id)) return prev;
            const next = new Set(prev);
            next.add(id);
            return next;
        });
    }, []);

    const { visibleSettledCount, activeLoadIds } = useMemo(() => {
        let settledCount = 0;
        const active = new Set<string>();
        for (const artwork of visibleArtworks) {
            if (settledIds.has(artwork.id)) {
                settledCount++;
                continue;
            }
            if (active.size < MAX_CONCURRENT_LOADS) {
                active.add(artwork.id);
            }
        }
        return { visibleSettledCount: settledCount, activeLoadIds: active };
    }, [visibleArtworks, settledIds]);

    const allVisibleSettled = visibleArtworks.length > 0 && visibleSettledCount >= visibleArtworks.length;

    const columns = useMemo(() => {
        const buckets: Array<Array<{ artwork: Artwork; index: number }>> = Array.from(
            { length: COLUMN_COUNT },
            () => []
        );
        visibleArtworks.forEach((artwork, index) => {
            buckets[index % COLUMN_COUNT].push({ artwork, index });
        });
        return buckets;
    }, [visibleArtworks]);

    useEffect(() => {
        const controller = new AbortController();
        let disposed = false;
        setList({ status: 'loading' });
        setVisibleCount(INITIAL_BATCH_SIZE);
        setSettledIds(new Set());
        setSelectedId(null);
        refreshController.current?.abort();
        refreshController.current = null;
        refreshRequest.current = null;
        refreshedArtworks.current.clear();
        refreshedAt.current = 0;

        fetchMuseumArtworks(museum.museum_code, controller)
            .then(items => { if (!disposed) setList({ status: 'ready', artworks: items }); })
            .catch(() => { if (!disposed) setList({ status: 'error' }); });
        return () => {
            disposed = true;
            controller.abort();
        };
    }, [museum.museum_code, listAttempt]);

    useEffect(() => () => refreshController.current?.abort(), []);

    useEffect(() => {
        const container = scrollRef.current;
        const sentinel = moreRef.current;
        if (!hasMore || !sentinel || !container) return;

        const pendingVisibleCount = visibleArtworks.length - visibleSettledCount;
        const canExpand =
            allVisibleSettled ||
            (pendingVisibleCount <= MAX_CONCURRENT_LOADS &&
                container.scrollHeight > container.clientHeight + 120);
        if (!canExpand) return;

        if (!window.IntersectionObserver) {
            setVisibleCount(count => Math.min(artworks.length, count + LOAD_MORE_BATCH_SIZE));
            return;
        }

        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                observer.disconnect();
                setVisibleCount(count => Math.min(artworks.length, count + LOAD_MORE_BATCH_SIZE));
            }
        }, { root: container, rootMargin: '240px 0px' });
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [hasMore, allVisibleSettled, visibleSettledCount, visibleArtworks.length, visibleCount, artworks.length]);

    const refreshArtwork = useCallback(async (artwork: Artwork) => {
        const cached = refreshedArtworks.current.get(artwork.id);
        if (cached?.url && cached.url !== artwork.url &&
            (cached.expiresAt === null || cached.expiresAt - Date.now() > 30_000)) {
            return cached;
        }

        if (!refreshRequest.current && Date.now() - refreshedAt.current < refreshReuseMs) {
            return cached ?? null;
        }

        if (!refreshRequest.current) {
            const controller = new AbortController();
            refreshController.current = controller;
            refreshRequest.current = fetchMuseumArtworks(museum.museum_code, controller, true)
                .then(items => {
                    const images = new Map(items.map(item => [item.id, item]));
                    refreshedArtworks.current = images;
                    return images;
                })
                .catch(() => null)
                .finally(() => {
                    refreshedAt.current = Date.now();
                    refreshRequest.current = null;
                    refreshController.current = null;
                });
        }
        return (await refreshRequest.current)?.get(artwork.id) ?? null;
    }, [museum.museum_code]);

    const latestArtwork = (artwork: Artwork) => {
        const refreshed = refreshedArtworks.current.get(artwork.id);
        return refreshed?.url ? refreshed : artwork;
    };

    return (
        <>
            <GalleryDialog labelId="museum-gallery-title" onClose={onClose}>
                {close => (
                    <div className={`relative h-[80vh] w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl ${selectedArtwork ? 'blur-lg' : ''}`}>
                        <button
                            type="button"
                            data-dialog-close
                            aria-label="Close gallery"
                            onMouseDown={event => event.preventDefault()}
                            onClick={close}
                            className="absolute top-4 right-4 z-10 rounded-full bg-white p-2 text-slate-700 shadow-lg outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        >
                            <X size={24} />
                        </button>
                        <div ref={scrollRef} className="h-full overflow-y-auto scrollbar-hide p-6 pt-16">
                            <h2 id="museum-gallery-title" className="mb-4 text-xl font-bold text-slate-900">{museum.museum_name}</h2>
                            {list.status === 'loading' && <p role="status" className="py-8 text-slate-600">Loading artworks…</p>}
                            {list.status === 'error' && (
                                <div className="py-8 text-slate-700">
                                    <p role="alert">Could not load artworks.</p>
                                    <button
                                        type="button"
                                        className="mt-3 rounded-md bg-slate-100 px-3 py-2 font-medium outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                                        onMouseDown={event => event.preventDefault()}
                                        onClick={() => {
                                            setList({ status: 'loading' });
                                            setListAttempt(attempt => attempt + 1);
                                        }}
                                    >
                                        Retry artwork list
                                    </button>
                                </div>
                            )}
                            {list.status === 'ready' && artworks.length === 0 && <p role="status">No artworks available.</p>}
                            {artworks.length > 0 && (
                                <div className="grid grid-cols-4 items-start gap-1">
                                    {columns.map((column, columnIndex) => (
                                        <div key={columnIndex} className="flex flex-col gap-1">
                                            {column.map(({ artwork, index }) => {
                                                const randomScale = 0.6 + (Math.sin(index * 12345) * 0.5 + 0.5) * 0.4;
                                                const randomOffsetX = (Math.sin(index * 7890) * 0.5 + 0.5) * 30 - 15;
                                                const shouldLoad = settledIds.has(artwork.id) || activeLoadIds.has(artwork.id);
                                                return (
                                                    <div key={artwork.id}>
                                                        <div
                                                            style={{
                                                                transform: `translateX(${randomOffsetX}px) scale(${randomScale})`,
                                                                transformOrigin: 'center'
                                                            }}
                                                        >
                                                            <ArtworkImage
                                                                artwork={latestArtwork(artwork)}
                                                                label={`Artwork ${index + 1}`}
                                                                shouldLoad={shouldLoad}
                                                                open={() => setSelectedId(artwork.id)}
                                                                refresh={refreshArtwork}
                                                                onSettled={markSettled}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ))}
                                </div>
                            )}
                            {hasMore && <div ref={moreRef} aria-hidden="true" className="h-px w-full" />}
                        </div>
                    </div>
                )}
            </GalleryDialog>

            {selectedArtwork && (
                <GalleryDialog labelId="artwork-preview-title" onClose={() => setSelectedId(null)}>
                    {close => (
                        <>
                            <h2 id="artwork-preview-title" className="sr-only">{`Artwork ${selectedIndex + 1}`}</h2>
                            <button
                                type="button"
                                data-dialog-close
                                aria-label="Close preview"
                                onMouseDown={event => event.preventDefault()}
                                onClick={close}
                                className="fixed top-8 right-8 z-30 rounded-full bg-black/50 p-3 text-white shadow-lg outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                            >
                                <X size={28} />
                            </button>
                            <button
                                type="button"
                                aria-label="Previous artwork"
                                disabled={selectedIndex === 0}
                                className="art-preview-navigation left-4 md:left-12"
                                onMouseDown={event => event.preventDefault()}
                                onClick={() => setSelectedId(artworks[selectedIndex - 1].id)}
                            >
                                <ChevronLeft size={40} />
                            </button>
                            <ArtworkImage
                                key={selectedArtwork.id}
                                artwork={latestArtwork(selectedArtwork)}
                                label={`Artwork ${selectedIndex + 1}`}
                                shouldLoad
                                preview
                                refresh={refreshArtwork}
                            />
                            <button
                                type="button"
                                aria-label="Next artwork"
                                disabled={selectedIndex === artworks.length - 1}
                                className="art-preview-navigation right-4 md:right-12"
                                onMouseDown={event => event.preventDefault()}
                                onClick={() => setSelectedId(artworks[selectedIndex + 1].id)}
                            >
                                <ChevronRight size={40} />
                            </button>
                        </>
                    )}
                </GalleryDialog>
            )}
        </>
    );
};
