'use no memo'
import { type ComponentProps } from 'react'

import {
	createResponsiveImage,
	type ResponsiveImageConfig,
} from './createResponsiveImage'
import { cx } from './cx'
import { ImageWithPlaceHolder } from './ImageWithPlaceHolder'

import styles from './createImage.module.css'

export type ImageProps = Omit<ComponentProps<'span'>, 'children'> & {
	alt?: string
	src?: string
}

/**
 * Creates a server component rendering `src` as a responsive image with a
 * placeholder, or as a plain image when `src` is a data URL or cannot be
 * processed.
 *
 * Size constraints passed through `className` or `style` apply to the
 * container and propagate to the image, whether it is responsive or a
 * fallback.
 */
export function createImage(config: ResponsiveImageConfig) {
	const getResponsiveImage = createResponsiveImage(config)
	return async function Image({ alt, src, className, ...rest }: ImageProps) {
		if (!src) return null
		const containerClassName = cx(styles.container, className)
		const image = src.startsWith('data:')
			? null
			: await getResponsiveImage(src, alt).catch(() => null)
		if (image)
			return (
				<ImageWithPlaceHolder
					image={image}
					imgClassName={styles.image}
					{...rest}
					className={containerClassName}
				/>
			)
		return (
			<span {...rest} className={containerClassName}>
				<img alt={alt} className={styles.image} src={src} />
			</span>
		)
	}
}
