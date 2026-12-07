'use no memo'
import { type ComponentProps } from 'react'

import { cx } from './cx'
import { getResponsiveImage } from './getResponsiveImage'
import { ImageWithPlaceHolder } from './ImageWithPlaceHolder'

import styles from './Image.module.css'

/**
 * Server component rendering `src` as a responsive image with a placeholder,
 * or as a plain image when `src` is a data URL or cannot be processed.
 *
 * Size constraints passed through `className` or `style` apply to the
 * container and propagate to the image, whether it is responsive or a
 * fallback.
 */
export async function Image({
	alt,
	src,
	className,
	...rest
}: Omit<ComponentProps<'span'>, 'children'> & { alt?: string; src?: string }) {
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
