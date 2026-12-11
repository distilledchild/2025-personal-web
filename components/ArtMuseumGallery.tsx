import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ArtMuseum, Artwork, fetchMuseumArtworks } from '../utils/artGallery';

const batchSize = 20;
const eagerCount = 4;
const refreshReuseMs = 3_000;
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
        dialog.showModal();
        dialog.querySelector<HTMLButtonElement>('[data-dialog-close]')?.focus();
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
            aria-labelledby={labelId}
            className="art-gallery-dialog fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-4"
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
    eager: boolean;
    preview?: boolean;
    open?: () => void;
    refresh: (artwork: Artwork) => Promise<Artwork | null>;
}> = ({ artwork, label, eager, preview, open, refresh }) => {
    const [image, setImage] = useState(() => ({
        source: artwork,
        status: artwork.url ? 'loading' : 'error',
        attempt: 0
    }));
    const [nearViewport, setNearViewport] = useState(eager);
    const slotRef = useRef<HTMLDivElement>(null);
    const repeated = useRef(false);
    const refreshed = useRef(false);
    const retryTimer = useRef<number | undefined>(undefined);
    const requestId = useRef(0);

    useEffect(() => () => {
        window.clearTimeout(retryTimer.current);
        requestId.current++;
    }, []);

    useEffect(() => {
        if (nearViewport) return;
        if (!window.IntersectionObserver) {
            setNearViewport(true);
            return;
        }
        const slot = slotRef.current;
        if (!slot) return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                setNearViewport(true);
                observer.disconnect();
            }
        });
        observer.observe(slot);
        return () => observer.disconnect();
    }, [nearViewport]);

    const reload = async (renew: boolean) => {
        const attemptId = ++requestId.current;
        setImage({ ...image, status: 'recovering' });
        const source = renew ? await refresh(image.source) : image.source;
        if (requestId.current !== attemptId) return;

        setImage({
            source: source ?? image.source,
            status: source?.url ? 'loading' : 'error',
            attempt: image.attempt + 1
        });
    };

    const handleError = () => {
        const aboutToExpire = image.source.expiresAt !== null && image.source.expiresAt - Date.now() < 30_000;
        if (!aboutToExpire && !repeated.current && !refreshed.current) {
            repeated.current = true;
            setImage({ ...image, status: 'recovering' });
            retryTimer.current = window.setTimeout(() => { void reload(false); }, 400);
        } else if (!refreshed.current) {
            refreshed.current = true;
            void reload(true);
        } else {
            setImage({ ...image, status: 'error' });
        }
    };

    const loaded = image.status === 'loaded';
    const imageElement = nearViewport && image.source.url && (loaded || image.status === 'loading') && (
        <img
            key={image.attempt}
            src={image.source.url}
            alt={label}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={eager ? 'high' : 'low'}
            onLoad={() => setImage({ ...image, status: 'loaded' })}
            onError={handleError}
            className={preview
                ? 'h-full w-full object-contain'
                : 'block w-full h-auto object-cover'}
        />
    );

    if (preview) {
        return (
            <div ref={slotRef} className="art-preview-image relative h-[75vh] w-[80vw] overflow-hidden rounded-xl">
                {imageElement}

                {image.status === 'error' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-2 text-center text-sm text-white">
                        <span role="status">{label} could not load.</span>
                        <button type="button" className="rounded-md bg-white px-3 py-1.5 font-medium text-slate-900 shadow-sm"
                            aria-label={`Retry ${label}`} onClick={() => {
                                refreshed.current = true;
                                void reload(true);
                            }}>
                            Retry
                        </button>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div
            ref={slotRef}
            className="rounded-xl overflow-hidden shadow-md hover:shadow-xl transition-all duration-300"
        >
            {open && image.status !== 'error' ? (
                <button
                    type="button"
                    className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500"
                    aria-label={`View ${label}`}
                    onClick={open}
                >
                    {imageElement}
                </button>
            ) : imageElement}

            {image.status === 'error' && (
                <div className="flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-slate-700">
                    <span role="status">{label} could not load.</span>
                    <button type="button" className="rounded-md bg-white px-3 py-1.5 font-medium text-slate-900 shadow-sm"
                        aria-label={`Retry ${label}`} onClick={() => {
                            refreshed.current = true;
                            void reload(true);
                        }}>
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
    const [visibleCount, setVisibleCount] = useState(batchSize);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const moreRef = useRef<HTMLButtonElement>(null);
    const refreshRequest = useRef<Promise<Map<string, Artwork> | null> | null>(null);
    const refreshController = useRef<AbortController | null>(null);
    const refreshedArtworks = useRef<Map<string, Artwork>>(new Map());
    const refreshedAt = useRef(0);
    const artworks = list.status === 'ready' ? list.artworks : [];
    const hasMore = visibleCount < artworks.length;
    const selectedIndex = artworks.findIndex(artwork => artwork.id === selectedId);
    const selectedArtwork = artworks[selectedIndex];

    useEffect(() => {
        const controller = new AbortController();
        let disposed = false;
        fetchMuseumArtworks(museum.museum_code, controller)
            .then(artworks => { if (!disposed) setList({ status: 'ready', artworks }); })
            .catch(() => { if (!disposed) setList({ status: 'error' }); });
        return () => {
            disposed = true;
            controller.abort();
        };
    }, [museum.museum_code, listAttempt]);

    useEffect(() => () => refreshController.current?.abort(), []);

    useEffect(() => {
        if (!hasMore || !moreRef.current || !scrollRef.current || !window.IntersectionObserver) return;
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                observer.disconnect();
                setVisibleCount(count => count + batchSize);
            }
        }, { root: scrollRef.current, rootMargin: '160px 0px' });
        observer.observe(moreRef.current);
        return () => observer.disconnect();
    }, [hasMore, visibleCount]);

    const refreshArtwork = async (artwork: Artwork) => {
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
    };

    const latestArtwork = (artwork: Artwork) => {
        const refreshed = refreshedArtworks.current.get(artwork.id);
        return refreshed?.url ? refreshed : artwork;
    };

    return (
        <>
            <GalleryDialog labelId="museum-gallery-title" onClose={onClose}>
                {close => (
                    <div className={`relative h-[80vh] w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl ${selectedArtwork ? 'blur-lg' : ''}`}>
                        <button type="button" data-dialog-close aria-label="Close gallery" onClick={close}
                            className="absolute top-4 right-4 z-10 rounded-full bg-white p-2 text-slate-700 shadow-lg">
                            <X size={24} />
                        </button>
                        <div ref={scrollRef} className="h-full overflow-y-auto scrollbar-hide p-6 pt-16">
                            <h2 id="museum-gallery-title" className="mb-4 text-xl font-bold text-slate-900">{museum.museum_name}</h2>
                            {list.status === 'loading' && <p role="status" className="py-8 text-slate-600">Loading artworks…</p>}
                            {list.status === 'error' && (
                                <div className="py-8 text-slate-700">
                                    <p role="alert">Could not load artworks.</p>
                                    <button type="button" className="mt-3 rounded-md bg-slate-100 px-3 py-2 font-medium"
                                        onClick={() => {
                                            setList({ status: 'loading' });
                                            setListAttempt(attempt => attempt + 1);
                                        }}>
                                        Retry artwork list
                                    </button>
                                </div>
                            )}
                            {list.status === 'ready' && artworks.length === 0 && <p role="status">No artworks available.</p>}
                            {artworks.length > 0 && (
                                <div className="columns-4 gap-1">
                                    {artworks.slice(0, visibleCount).map((artwork, index) => {
                                        const randomScale = 0.6 + (Math.sin(index * 12345) * 0.5 + 0.5) * 0.4;
                                        const randomOffsetX = (Math.sin(index * 7890) * 0.5 + 0.5) * 30 - 15;
                                        return (
                                            <div key={artwork.id} className="break-inside-avoid mb-1">
                                                <div
                                                    style={{
                                                        transform: `translateX(${randomOffsetX}px) scale(${randomScale})`,
                                                        transformOrigin: 'center'
                                                    }}
                                                >
                                                    <ArtworkImage artwork={latestArtwork(artwork)} label={`Artwork ${index + 1}`}
                                                        eager={index < eagerCount} open={() => setSelectedId(artwork.id)} refresh={refreshArtwork} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            {hasMore && (
                                <button ref={moreRef} type="button" className="mt-4 rounded-md bg-slate-100 px-3 py-2 font-medium"
                                    onClick={() => setVisibleCount(count => count + batchSize)}>
                                    Load more artworks
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </GalleryDialog>

            {selectedArtwork && (
                <GalleryDialog labelId="artwork-preview-title" onClose={() => setSelectedId(null)}>
                    {close => (
                        <>
                            <h2 id="artwork-preview-title" className="sr-only">{`Artwork ${selectedIndex + 1}`}</h2>
                            <button type="button" data-dialog-close aria-label="Close preview" onClick={close}
                                className="fixed top-8 right-8 z-30 rounded-full bg-black/50 p-3 text-white shadow-lg">
                                <X size={28} />
                            </button>
                            <button type="button" aria-label="Previous artwork" disabled={selectedIndex === 0}
                                className="art-preview-navigation left-4 md:left-12"
                                onClick={() => setSelectedId(artworks[selectedIndex - 1].id)}>
                                <ChevronLeft size={40} />
                            </button>
                            <ArtworkImage key={selectedArtwork.id} artwork={latestArtwork(selectedArtwork)}
                                label={`Artwork ${selectedIndex + 1}`} eager preview refresh={refreshArtwork} />
                            <button type="button" aria-label="Next artwork" disabled={selectedIndex === artworks.length - 1}
                                className="art-preview-navigation right-4 md:right-12"
                                onClick={() => setSelectedId(artworks[selectedIndex + 1].id)}>
                                <ChevronRight size={40} />
                            </button>
                        </>
                    )}
                </GalleryDialog>
            )}
        </>
    );
};
