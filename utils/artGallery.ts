import { API_URL } from './apiConfig';

export interface ArtMuseum {
    city?: string | null;
    city_name?: string | null;
    museum_code: string;
    museum_name: string;
    state: string;
    coordinates?: [number, number] | null;
    fips_code?: string | null;
}

export interface Artwork {
    id: string;
    url: string | null;
    expiresAt: number | null;
}

const artMuseumsUrl = `${API_URL}/api/interests/art-museums`;
const artTopologyUrl = 'https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json';
const requestTimeoutMs = 12_000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}

function isMuseum(value: unknown): value is ArtMuseum {
    return isRecord(value) && isText(value.museum_code) && isText(value.museum_name) &&
        isText(value.state) && (value.city == null || typeof value.city === 'string') &&
        (value.city_name == null || typeof value.city_name === 'string') &&
        (value.fips_code == null || (typeof value.fips_code === 'string' && /^\d{2}$/.test(value.fips_code))) &&
        (value.coordinates == null || (Array.isArray(value.coordinates) && value.coordinates.length === 2 &&
            Number.isFinite(value.coordinates[0]) && Math.abs(value.coordinates[0]) <= 180 &&
            Number.isFinite(value.coordinates[1]) && Math.abs(value.coordinates[1]) <= 90));
}

async function fetchArtJson(url: string, controller: AbortController): Promise<unknown> {
    const timer = window.setTimeout(() => controller.abort(), requestTimeoutMs);
    try {
        const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(`Art request failed (${response.status})`);
        return await response.json();
    } finally {
        window.clearTimeout(timer);
    }
}

export async function fetchArtMap(controller: AbortController) {
    const [museums, topology] = await Promise.all([
        fetchArtJson(artMuseumsUrl, controller),
        fetchArtJson(artTopologyUrl, controller)
    ]);
    if (!Array.isArray(museums) || !museums.every(isMuseum)) {
        throw new Error('Invalid art museum list');
    }
    const states = isRecord(topology) && isRecord(topology.objects) ? topology.objects.states : null;
    if (!isRecord(topology) || topology.type !== 'Topology' || !Array.isArray(topology.arcs) ||
        !isRecord(states) || states.type !== 'GeometryCollection' || !Array.isArray(states.geometries) ||
        !states.geometries.every(geometry => isRecord(geometry) && isText(geometry.id) &&
            (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') &&
            Array.isArray(geometry.arcs) && isRecord(geometry.properties) && isText(geometry.properties.name))) {
        throw new Error('Invalid art map geometry');
    }

    // The map renderer selects the first object in a topology.
    return { museums, topology: { ...topology, objects: { states } } };
}

function parseImageUrl(value: unknown) {
    if (!isText(value)) return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
    } catch {
        return null;
    }
}

function isArtwork(value: unknown): value is Artwork {
    return isRecord(value) && isText(value.id) &&
        (value.url === null || parseImageUrl(value.url) !== null) &&
        (value.expiresAt === null || (typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt)));
}

export async function fetchMuseumArtworks(code: string, controller: AbortController, refresh = false) {
    const url = `${artMuseumsUrl}/${encodeURIComponent(code)}/artworks${refresh ? '?refresh=1' : ''}`;
    const data = await fetchArtJson(url, controller);
    if (!isRecord(data) || !Array.isArray(data.artworks)) throw new Error('Invalid artwork list');

    const artworks = new Map<string, Artwork>();
    if (data.items !== undefined) {
        if (!Array.isArray(data.items) || !data.items.every(isArtwork)) throw new Error('Invalid artwork entries');
        for (const item of data.items) artworks.set(item.id, item);
    } else {
        // Older servers return only URLs. The object path stays stable across signatures.
        for (const value of data.artworks) {
            const imageUrl = parseImageUrl(value);
            if (!imageUrl || typeof value !== 'string') throw new Error('Invalid artwork URL');
            const id = imageUrl.origin + imageUrl.pathname;
            artworks.set(id, { id, url: value, expiresAt: null });
        }
    }
    return [...artworks.values()];
}
