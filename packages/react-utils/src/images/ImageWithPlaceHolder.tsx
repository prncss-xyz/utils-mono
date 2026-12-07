'use client'
import { type ComponentProps, useEffect, useRef, useState } from 'react'

import { cx } from './cx'
import { type ResponsiveImage } from './responsiveImage'

import styles from './ImageWithPlaceHolder.module.css'

/**
 * Shows the blurred `placeholder` of a responsive image until the full image
 * has loaded. `className` and `style` apply to the container, `imgClassName`
 * to both images.
 */
export function ImageWithPlaceHolder({
	image: { alt, height, placeholder, src, srcSet, width },
	className,
	imgClassName,
	...rest
}: Omit<ComponentProps<'span'>, 'children'> & {
	image: ResponsiveImage
	imgClassName?: string
}) {
	const [loaded, setLoaded] = useState(false)
	const imgRef = useRef<HTMLImageElement>(null)
	useEffect(() => {
		if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
			setLoaded(true)
		}
	}, [])
	return (
		<span {...rest} className={cx(styles.container, className)}>
			<img
				alt={alt}
				aria-hidden='true'
				className={cx(styles.content, imgClassName, loaded && styles.hidden)}
				height={height}
				src={placeholder}
				width={width}
			/>
			<img
				alt={alt}
				className={cx(styles.content, imgClassName, !loaded && styles.hidden)}
				height={height}
				onLoad={() => setLoaded(true)}
				onError={() => setLoaded(false)}
				ref={imgRef}
				src={src}
				srcSet={srcSet}
				width={width}
			/>
		</span>
	)
}
