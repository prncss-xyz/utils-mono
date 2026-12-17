import { createHash } from 'node:crypto'
import {
	copyFile,
	mkdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises'
import { extname, join } from 'node:path'

import sharp from 'sharp'

import { invariant } from '../functions'
import type { ResponsiveImage } from './responsiveImage'

const transformVersion = 1
const fetchRetryDelays = [250, 1000]

export type ResponsiveImageFormat = 'avif' | 'webp'

export type ResponsiveImageConfig = {
	/** Directory holding fetched originals, generated variants and the manifest. */
	cacheRoot?: string
	/** Image encoding of the generated variants. */
	format?: ResponsiveImageFormat
	output: {
		/** Directory where variants are emitted, served at `publicPrefix`. */
		dir: string
		/** URL prefix under which `dir` is served, including the trailing slash. */
		publicPrefix: string
	}
	quality?: number
	/** Variant widths; the largest one is used as `src`. */
	widths?: readonly number[]
}

type CachedOriginalRecord = {
	contentHash: string
	contentType?: string | undefined
	etag?: string | undefined
	filename: string
	height: number
	lastModified?: string | undefined
	updatedAt: string
	url: string
	urlHash: string
	width: number
}

type CachedOriginal = CachedOriginalRecord & {
	path: string
}

type CachedVariant = {
	filename: string
	path: string
	width: number
}

type Manifest = {
	originals: Record<string, CachedOriginalRecord>
}

function hashBuffer(input: Buffer) {
	return createHash('sha256').update(input).digest('hex')
}

function hashString(input: string) {
	return hashBuffer(Buffer.from(input))
}

function hashJson(input: unknown) {
	return hashString(JSON.stringify(input))
}

function shortHash(input: string) {
	return input.slice(0, 12)
}

async function fileExists(filePath: string) {
	try {
		await stat(filePath)
		return true
	} catch {
		return false
	}
}

const contentTypeExtensions = [
	['jpeg', 'jpg'],
	['png', 'png'],
	['webp', 'webp'],
	['gif', 'gif'],
	['avif', 'avif'],
] as const

function getOriginalExtension(remoteUrl: string, contentType?: string | null) {
	const known = contentTypeExtensions.find(([fragment]) =>
		contentType?.includes(fragment),
	)
	return known ? known[1] : getUrlExtension(remoteUrl)
}

function getUrlExtension(remoteUrl: string) {
	try {
		const extension = extname(new URL(remoteUrl).pathname).replace(/^\./, '')
		return extension || 'bin'
	} catch {
		return 'bin'
	}
}

function wait(delay: number) {
	return new Promise((resolve) => {
		setTimeout(resolve, delay)
	})
}

async function fetchRemoteImage(remoteUrl: string, attempt = 0) {
	try {
		const response = await fetch(remoteUrl)
		if (!response.ok) {
			throw new Error(
				`Failed to fetch image: ${response.status} ${response.statusText}`,
			)
		}
		return response
	} catch (error) {
		const delay = fetchRetryDelays[attempt]
		if (delay === undefined) throw error
		await wait(delay)
		return fetchRemoteImage(remoteUrl, attempt + 1)
	}
}

async function getPlaceholder(
	input: Buffer | string,
	width: number,
	height: number,
) {
	const buffer = await sharp(input).resize(20).blur().webp().toBuffer()
	const href = `data:image/webp;base64,${buffer.toString('base64')}`
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image href="${href}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/></svg>`
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

/**
 * Creates a function that fetches a remote image, caches it, generates
 * resized variants and emits them to `output.dir`. When fetching fails, the
 * last cached original for the same URL is used.
 */
export function createResponsiveImage({
	cacheRoot = './.cache/responsive-images/',
	format = 'webp',
	output,
	quality = 80,
	widths = [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
}: ResponsiveImageConfig) {
	if (widths.length === 0) throw new Error('widths must not be empty')
	const defaultWidth = Math.max(...widths)
	const originalsDir = join(cacheRoot, 'originals')
	const variantsDir = join(cacheRoot, 'variants')
	const manifestPath = join(cacheRoot, 'manifest.json')

	let directoriesReady: Promise<unknown> | undefined
	function ensureDirectories() {
		directoriesReady ??= Promise.all([
			mkdir(originalsDir, { recursive: true }),
			mkdir(variantsDir, { recursive: true }),
			mkdir(output.dir, { recursive: true }),
		])
		return directoriesReady
	}

	async function readManifest() {
		try {
			return JSON.parse(await readFile(manifestPath, 'utf8')) as Manifest
		} catch {
			return { originals: {} } satisfies Manifest
		}
	}

	async function writeManifest(manifest: Manifest) {
		const tempPath = `${manifestPath}.${process.pid}-${Date.now()}.tmp`
		await writeFile(tempPath, `${JSON.stringify(manifest, null, '\t')}\n`)
		await rename(tempPath, manifestPath)
	}

	async function readCachedOriginal(record?: CachedOriginalRecord) {
		if (!record) return null

		const originalPath = join(originalsDir, record.filename)
		if (!(await fileExists(originalPath))) return null

		return {
			...record,
			path: originalPath,
		} satisfies CachedOriginal
	}

	async function fetchOriginal(remoteUrl: string) {
		const response = await fetchRemoteImage(remoteUrl)
		const buffer = Buffer.from(await response.arrayBuffer())
		const contentHash = hashBuffer(buffer)
		const urlHash = shortHash(hashString(remoteUrl))
		const contentType = response.headers.get('content-type') ?? undefined
		const extension = getOriginalExtension(remoteUrl, contentType)
		const filename = `${urlHash}-${shortHash(contentHash)}.${extension}`
		const originalPath = join(originalsDir, filename)
		const { height = 1, width = 1 } = await sharp(buffer).metadata()

		if (!(await fileExists(originalPath))) {
			await writeFile(originalPath, buffer)
		}

		return {
			contentHash,
			contentType,
			etag: response.headers.get('etag') ?? undefined,
			filename,
			height,
			lastModified: response.headers.get('last-modified') ?? undefined,
			path: originalPath,
			updatedAt: new Date().toISOString(),
			url: remoteUrl,
			urlHash,
			width,
		} satisfies CachedOriginal
	}

	async function getOriginal(remoteUrl: string) {
		const urlHash = shortHash(hashString(remoteUrl))
		const manifest = await readManifest()

		try {
			const original = await fetchOriginal(remoteUrl)
			const { path: _path, ...record } = original
			manifest.originals[urlHash] = record
			await writeManifest(manifest)
			return original
		} catch (error) {
			const cachedOriginal = await readCachedOriginal(
				manifest.originals[urlHash],
			)
			if (cachedOriginal) return cachedOriginal
			throw new Error(`No cached image is available for ${remoteUrl}`, {
				cause: error,
			})
		}
	}

	async function getVariant(original: CachedOriginal, width: number) {
		const variantHash = shortHash(
			hashJson({
				contentHash: original.contentHash,
				format,
				quality,
				transformVersion,
				url: original.url,
				width,
			}),
		)
		const filename = `${variantHash}.${format}`
		const variantPath = join(variantsDir, filename)

		if (!(await fileExists(variantPath))) {
			const tempPath = `${variantPath}.${process.pid}-${Date.now()}.tmp`
			try {
				await sharp(original.path)
					.resize(width)
					.toFormat(format, { quality })
					.toFile(tempPath)
				await rename(tempPath, variantPath)
			} catch (error) {
				await rm(tempPath, { force: true })
				if (!(await fileExists(variantPath))) throw error
			}
		}

		return { filename, path: variantPath, width } satisfies CachedVariant
	}

	async function emitVariant(variant: CachedVariant) {
		const emittedPath = join(output.dir, variant.filename)
		if (!(await fileExists(emittedPath))) {
			await copyFile(variant.path, emittedPath)
		}
	}

	return async function getResponsiveImage(
		remoteUrl: string,
		alt?: string,
	): Promise<ResponsiveImage> {
		await ensureDirectories()
		const original = await getOriginal(remoteUrl)
		const [placeholder, variants] = await Promise.all([
			getPlaceholder(original.path, original.width, original.height),
			Promise.all(widths.map((width) => getVariant(original, width))),
		])
		await Promise.all(variants.map(emitVariant))
		const defaultVariant = variants.find(
			(variant) => variant.width === defaultWidth,
		)
		invariant(defaultVariant, 'The default variant must exist')

		return {
			alt,
			height: original.height,
			placeholder,
			src: `${output.publicPrefix}${defaultVariant.filename}`,
			srcSet: variants
				.map(
					(variant) =>
						`${output.publicPrefix}${variant.filename} ${variant.width}w`,
				)
				.join(', '),
			width: original.width,
		}
	}
}
