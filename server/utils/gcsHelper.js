/**
 * Google Cloud Storage Helper Functions
 * Provides common utilities for GCS operations including Signed URL generation
 */

/**
 * Generate a signed URL for a GCS file
 * @param {Object} storage - GCS Storage instance
 * @param {string} bucketName - GCS bucket name
 * @param {string} filePath - File path within the bucket (e.g., 'blog/bio/image.jpg')
 * @param {number} expiryMinutes - Expiry time in minutes (default: 60)
 * @returns {Promise<string>} Signed URL
 */
export async function generateSignedUrl(storage, bucketName, filePath, expiryMinutes = 60) {
    try {
        const bucket = storage.bucket(bucketName);
        const file = bucket.file(filePath);

        // Check if file exists
        const [exists] = await file.exists();
        if (!exists) {
            throw new Error(`File not found: ${filePath}`);
        }

        // Generate signed URL
        const [signedUrl] = await file.getSignedUrl({
            version: 'v4',
            action: 'read',
            expires: Date.now() + expiryMinutes * 60 * 1000,
        });

        return signedUrl;
    } catch (error) {
        console.error(`Error generating signed URL for ${filePath}:`, error);
        throw error;
    }
}

/**
 * Generate signed URLs for multiple files
 * @param {Object} storage - GCS Storage instance
 * @param {string} bucketName - GCS bucket name
 * @param {string[]} filePaths - Array of file paths
 * @param {number} expiryMinutes - Expiry time in minutes (default: 60)
 * @returns {Promise<string[]>} Array of signed URLs
 */
export async function generateSignedUrls(storage, bucketName, filePaths, expiryMinutes = 60) {
    const promises = filePaths.map(filePath =>
        generateSignedUrl(storage, bucketName, filePath, expiryMinutes)
    );
    return Promise.all(promises);
}

const SIGNING_CONCURRENCY = 8;
const SIGNING_CACHE_LIMIT = 2_000;
const EXPIRY_BUFFER_MS = 5 * 60_000;
const REFRESH_COOLDOWN_MS = 10_000;
const signingCaches = new WeakMap();
const signingQueue = [];
let activeSigners = 0;

async function withSigningSlot(sign) {
    if (activeSigners < SIGNING_CONCURRENCY) {
        activeSigners++;
    } else {
        await new Promise(resolve => signingQueue.push(resolve));
    }
    try {
        return await sign();
    } finally {
        const next = signingQueue.shift();
        if (next) next();
        else activeSigners--;
    }
}

function signListedFile(cache, bucketName, file, expiryMinutes, refresh) {
    const key = JSON.stringify([bucketName, file.name, file.metadata?.generation, expiryMinutes]);
    const now = Date.now();
    const pending = cache.pending.get(key);
    if (pending) return pending;

    const cached = cache.urls.get(key);
    const expiryBuffer = Math.min(EXPIRY_BUFFER_MS, expiryMinutes * 6_000);
    if (cached && cached.expiresAt - now > expiryBuffer &&
        (!refresh || now - cached.signedAt < REFRESH_COOLDOWN_MS)) {
        cache.urls.delete(key);
        cache.urls.set(key, cached);
        return cached;
    }

    const request = withSigningSlot(async () => {
        const signedAt = Date.now();
        const expiresAt = signedAt + expiryMinutes * 60_000;
        const [url] = await file.getSignedUrl({ version: 'v4', action: 'read', expires: expiresAt });
        if (!url) throw new Error('GCS returned an empty signed URL');

        const entry = { url, signedAt, expiresAt };
        cache.urls.delete(key);
        if (cache.urls.size >= SIGNING_CACHE_LIMIT) {
            cache.urls.delete(cache.urls.keys().next().value);
        }
        cache.urls.set(key, entry);
        return entry;
    }).finally(() => cache.pending.delete(key));

    cache.pending.set(key, request);
    return request;
}

export async function getSignedFilesForPrefix(
    storage,
    bucketName,
    prefix,
    fileFilter = /\.(png|jpg|jpeg|gif|webp)$/i,
    expiryMinutes = 60,
    { refresh = false } = {}
) {
    const [files] = await storage.bucket(bucketName).getFiles({ prefix, delimiter: '/' });
    const images = files.filter(file => fileFilter.test(file.name));
    let cache = signingCaches.get(storage);
    if (!cache) {
        cache = { urls: new Map(), pending: new Map() };
        signingCaches.set(storage, cache);
    }

    const signatures = await Promise.allSettled(images.map(async file =>
        signListedFile(cache, bucketName, file, expiryMinutes, refresh)
    ));

    return signatures.map((result, index) => {
        const id = images[index].name;
        if (result.status === 'fulfilled') {
            const { url, expiresAt } = result.value;
            return { id, url, expiresAt };
        }
        console.warn('[ART-MUSEUM] Could not sign artwork', { id });
        return { id, url: null, expiresAt: null };
    });
}

export async function generateSignedUrlsForPrefix(storage, bucketName, prefix, fileFilter, expiryMinutes) {
    const files = await getSignedFilesForPrefix(storage, bucketName, prefix, fileFilter, expiryMinutes);
    return files.flatMap(file => file.url ? [file.url] : []);
}

/**
 * Validate file path to prevent path traversal attacks
 * @param {string} filePath - File path to validate
 * @returns {boolean} True if valid, false otherwise
 */
export function isValidFilePath(filePath) {
    // Prevent path traversal
    if (filePath.includes('..')) {
        return false;
    }

    // Ensure no absolute paths
    if (filePath.startsWith('/')) {
        return false;
    }

    return true;
}
